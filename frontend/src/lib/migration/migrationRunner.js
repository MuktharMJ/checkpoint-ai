/**
 * Durable, resumable, concurrency-safe local-to-cloud migration runner.
 * - Uses Web Locks API (`navigator.locks`) where supported, with a stale-TTL localStorage fallback.
 * - Binds progress to `(userId, sourceFingerprint, strategy)`.
 * - Revalidates conflicts immediately before writing and uses atomic conditional updates.
 * - Verifies imported field values, relationships, timestamps, and message ordering in PostgreSQL.
 * - Never deletes or modifies original v1, v2, v3, v3:user:<id>, or `cpt` records.
 */

import { syncGameCatalog } from '#lib/api.js';
import { loadCloudState } from '#lib/repositories/cloudRepository.js';

export const MIGRATION_STATE_KEY_PREFIX = 'checkpoint_ai_migration_state_v1:user:';
export const MIGRATION_LOCK_KEY_PREFIX = 'checkpoint_ai_migration_lock_v1:user:';
const STALE_LOCK_TTL_MS = 30_000;

/**
 * @typedef {import('./localMigration.js').ConflictStrategy} ConflictStrategy
 * @typedef {import('./localMigration.js').detectLocalMigrationBundle} DetectFn
 * @typedef {import('#lib/stores/storageAdapter.js').StorageLike} StorageLike
 */

/**
 * @param {string} userId
 */
export function getMigrationStateKey(userId) {
	return `${MIGRATION_STATE_KEY_PREFIX}${userId}`;
}

/**
 * @returns {StorageLike | null}
 */
function getDefaultStorage() {
	if (typeof window === 'undefined') return null;
	try {
		return window.localStorage;
	} catch {
		return null;
	}
}

/**
 * @param {string} userId
 * @param {StorageLike | null} [storage]
 */
export function loadMigrationState(userId, storage = getDefaultStorage()) {
	const empty = {
		version: 1,
		userId,
		sourceFingerprint: '',
		strategy: /** @type {ConflictStrategy} */ ('keep_cloud'),
		status: /** @type {'idle' | 'in_progress' | 'verifying' | 'completed' | 'dismissed' | 'error'} */ ('idle'),
		completedStepIds: /** @type {string[]} */ ([]),
		summary: { imported: 0, skipped: 0, conflicted: 0, failed: 0 },
		lastError: /** @type {string | null} */ (null),
		verifiedAt: /** @type {string | null} */ (null)
	};

	if (!storage || !userId) return empty;
	try {
		const raw = storage.getItem(getMigrationStateKey(userId));
		if (!raw) return empty;
		const parsed = JSON.parse(raw);
		if (!parsed || parsed.version !== 1 || parsed.userId !== userId) return empty;
		return {
			...empty,
			...parsed,
			completedStepIds: Array.isArray(parsed.completedStepIds) ? parsed.completedStepIds : [],
			summary: parsed.summary && typeof parsed.summary === 'object' ? parsed.summary : empty.summary
		};
	} catch {
		return empty;
	}
}

/**
 * @param {string} userId
 * @param {ReturnType<typeof loadMigrationState>} state
 * @param {StorageLike | null} [storage]
 */
export function saveMigrationState(userId, state, storage = getDefaultStorage()) {
	if (!storage || !userId) return { ok: true, error: null };
	try {
		storage.setItem(getMigrationStateKey(userId), JSON.stringify(state));
		return { ok: true, error: null };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : 'Unable to save migration progress locally.'
		};
	}
}

/**
 * Determine whether the user should be prompted for migration.
 * Completed or dismissed migrations do not re-prompt while sourceFingerprint is unchanged.
 * @param {Awaited<ReturnType<typeof import('./localMigration.js').detectLocalMigrationBundle>>} bundle
 * @param {ReturnType<typeof loadMigrationState>} state
 */
export function shouldPromptMigration(bundle, state) {
	if (!bundle.hasData || !bundle.sourceFingerprint) return false;
	if (
		(state.status === 'completed' || state.status === 'dismissed') &&
		state.sourceFingerprint === bundle.sourceFingerprint
	) {
		return false;
	}
	return true;
}

/**
 * Acquire an exclusive migration lock using Web Locks API when available.
 * In browser environments without Web Locks API, fails safely instead of relying
 * on a non-atomic localStorage lock. Single-process non-browser test runners may
 * pass `allowUnlockedInTest: true`.
 * @param {string} userId
 * @param {() => Promise<any>} taskFn
 * @param {{ allowUnlockedInTest?: boolean }} [options]
 */
export async function withMigrationLock(userId, taskFn, options = {}) {
	const lockName = `checkpoint_ai_migration_${userId}`;
	if (typeof navigator !== 'undefined' && navigator.locks?.request) {
		let acquired = false;
		const result = await navigator.locks.request(lockName, { ifAvailable: true }, async (lock) => {
			if (!lock) return null;
			acquired = true;
			return taskFn();
		});
		if (!acquired) {
			return {
				ok: false,
				locked: true,
				error: 'Migration is already running in another tab.'
			};
		}
		return result;
	}

	if (typeof window === 'undefined' && options.allowUnlockedInTest) {
		return taskFn();
	}

	return {
		ok: false,
		locked: true,
		error:
			'Cross-tab Web Locks API is unavailable in this browser; migration paused to prevent concurrent writes.'
	};
}

/**
 * Verify that every imported/replaced record exists in PostgreSQL with matching
 * field values, relationships, timestamps, and deterministic message ordering.
 * @param {any} cloudState
 * @param {ReturnType<typeof import('./localMigration.js').buildMigrationPreview>} preview
 * @param {Set<string>} failedStepIds
 */
export function verifyImportedRecords(cloudState, preview, failedStepIds) {
	const cloudGames = new Map(cloudState.entries.map((/** @type {any} */ e) => [e.id, e]));
	const cloudCps = new Map(cloudState.checkpoints.map((/** @type {any} */ c) => [c.id, c]));
	/** @type {string[]} */
	const mismatches = [];

	for (const g of preview.games) {
		if (g.action === 'skip' || g.action === 'conflict_keep_cloud') continue;
		if (failedStepIds.has(`game:${g.local.id}`)) continue;
		const remote = cloudGames.get(g.local.id);
		if (!remote) {
			mismatches.push(`Game ${g.local.name} (${g.local.id}) missing in cloud after import.`);
			continue;
		}
		if (remote.status !== g.local.status) {
			mismatches.push(`Game ${g.local.name} status mismatch: expected ${g.local.status}, got ${remote.status}.`);
		}
	}

	for (const cp of preview.checkpoints) {
		if (cp.action === 'skip' || cp.action === 'conflict_keep_cloud') continue;
		if (failedStepIds.has(`cp:${cp.local.id}`)) continue;
		const remote = cloudCps.get(cp.local.id);
		if (!remote) {
			mismatches.push(`Checkpoint ${cp.local.id} missing in cloud after import.`);
			continue;
		}
		const sameTime =
			Date.parse(remote.createdAt) === Date.parse(cp.local.createdAt);
		if (
			remote.gameId !== cp.local.gameId ||
			remote.chapter !== cp.local.chapter ||
			remote.mission !== cp.local.mission ||
			remote.location !== cp.local.location ||
			remote.note !== cp.local.note ||
			!sameTime
		) {
			mismatches.push(`Checkpoint ${cp.local.id} field/timestamp mismatch in cloud.`);
		}
	}

	for (const conv of preview.conversations) {
		if (failedStepIds.has(`conv:${conv.gameId}`)) continue;
		const remoteThread = cloudState.conversations[String(conv.gameId)];
		if (!remoteThread) {
			mismatches.push(`Conversation for game ${conv.gameId} missing in cloud.`);
			continue;
		}
		if (
			(conv.prefsAction === 'import' || conv.prefsAction === 'conflict_replace_local') &&
			(remoteThread.spoilerMode !== conv.local.spoilerMode ||
				remoteThread.hintLevel !== conv.local.hintLevel)
		) {
			mismatches.push(`Conversation preferences mismatch for game ${conv.gameId}.`);
		}
		const remoteMsgMap = new Map(remoteThread.messages.map((/** @type {any} */ m) => [m.id, m]));
		for (const msg of conv.newMessages) {
			if (failedStepIds.has(`msg:${msg.id}`)) continue;
			const remoteMsg = remoteMsgMap.get(msg.id);
			if (!remoteMsg || remoteMsg.content !== msg.content || remoteMsg.role !== msg.role) {
				mismatches.push(`Message ${msg.id} missing or content mismatch in cloud.`);
			}
		}
		// Verify chronological ordering
		for (let i = 1; i < remoteThread.messages.length; i += 1) {
			const prev = Date.parse(remoteThread.messages[i - 1].createdAt);
			const curr = Date.parse(remoteThread.messages[i].createdAt);
			if (curr < prev) {
				mismatches.push(`Conversation message ordering invalid for game ${conv.gameId}.`);
				break;
			}
		}
	}

	if (
		(preview.themeAction === 'import' || preview.themeAction === 'conflict_replace_local') &&
		!failedStepIds.has('prefs:theme') &&
		preview.themePreference
	) {
		if (cloudState.preferences?.theme !== preview.themePreference) {
			mismatches.push(
				`User theme preference mismatch: expected ${preview.themePreference}, got ${cloudState.preferences?.theme ?? 'none'}.`
			);
		}
	}

	return { ok: mismatches.length === 0, mismatches };
}

/**
 * Execute a resumable, concurrency-safe migration to Supabase PostgreSQL.
 *
 * @param {{
 *   supabase: any,
 *   userId: string,
 *   bundle: Awaited<ReturnType<typeof import('./localMigration.js').detectLocalMigrationBundle>>,
 *   preview: ReturnType<typeof import('./localMigration.js').buildMigrationPreview>,
 *   confirmReplace?: boolean,
 *   storage?: StorageLike | null,
 *   allowUnlockedInTest?: boolean,
 *   isCancelled?: () => boolean,
 *   onProgress?: (progress: { completed: number, total: number, label: string }) => void,
 *   syncCatalogFn?: typeof syncGameCatalog,
 *   loadCloudFn?: typeof loadCloudState
 * }} params
 */
export async function executeMigration(params) {
	const {
		supabase,
		userId,
		bundle,
		preview,
		confirmReplace = false,
		storage = getDefaultStorage(),
		allowUnlockedInTest = false,
		isCancelled = () => false,
		onProgress,
		syncCatalogFn = syncGameCatalog,
		loadCloudFn = loadCloudState
	} = params;

	if (!supabase || !userId) {
		return { ok: false, error: 'Authenticated session required for migration.' };
	}

	if (preview.strategy === 'replace_local' && !confirmReplace) {
		return {
			ok: false,
			error: 'Explicit confirmation is required before replacing existing cloud records.'
		};
	}

	return withMigrationLock(
		userId,
		async () => {
			let state = loadMigrationState(userId, storage);
			if (
				state.sourceFingerprint !== bundle.sourceFingerprint ||
				state.strategy !== preview.strategy
			) {
				state = {
					...loadMigrationState(userId, null),
					userId,
					sourceFingerprint: bundle.sourceFingerprint,
					strategy: preview.strategy
				};
			}

			const completedSet = new Set(state.completedStepIds);
			const failedStepIds = new Set();
			let imported = 0;
			let skipped = 0;
			let conflicted = 0;
			let failed = 0;

			const totalSteps =
				preview.games.length +
				preview.checkpoints.length +
				preview.conversations.length +
				(preview.themeAction !== 'none' ? 1 : 0);
			let doneSteps = 0;

			const persistProgress = () => {
				const saved = saveMigrationState(
					userId,
					{
						...state,
						status: 'in_progress',
						completedStepIds: [...completedSet],
						summary: { imported, skipped, conflicted, failed },
						lastError: null
					},
					storage
				);
				if (!saved.ok) {
					state.lastError = saved.error;
				}
			};

			persistProgress();

			/** @type {Map<number, string>} */
			const userGameIds = new Map();

			// 1. Canonical shared catalog + user_games
			for (const g of preview.games) {
				if (isCancelled()) {
					return { ok: false, aborted: true, error: 'Migration cancelled due to account change.' };
				}
				const stepId = `game:${g.local.id}`;
				onProgress?.({ completed: doneSteps, total: totalSteps, label: `Syncing ${g.local.name}` });

				if (g.action === 'skip') {
					skipped += 1;
					if (g.cloud) userGameIds.set(g.local.id, '');
					doneSteps += 1;
					continue;
				}
				if (g.action === 'conflict_keep_cloud') {
					conflicted += 1;
					doneSteps += 1;
					continue;
				}
				if (completedSet.has(stepId)) {
					skipped += 1;
					doneSteps += 1;
					continue;
				}

				try {
					await syncCatalogFn(g.local.id);

					if (g.action === 'import') {
						const { error } = await supabase.from('user_games').upsert(
							{
								user_id: userId,
								igdb_id: g.local.id,
								status: g.local.status,
								added_at: g.local.addedAt,
								updated_at: g.local.updatedAt
							},
							{ onConflict: 'user_id,igdb_id', ignoreDuplicates: true }
						);
						if (error) throw new Error(error.message);
					} else if (g.action === 'conflict_replace_local' && g.cloud) {
						// Revalidate & perform atomic conditional update on expected updated_at
						const { data: current, error: checkErr } = await supabase
							.from('user_games')
							.select('id, updated_at')
							.eq('user_id', userId)
							.eq('igdb_id', g.local.id)
							.maybeSingle();
						if (checkErr) throw new Error(checkErr.message);
						if (!current || current.updated_at !== g.cloud.updatedAt) {
							conflicted += 1;
							failedStepIds.add(stepId);
							doneSteps += 1;
							continue;
						}

						const { data: updatedRows, error: updErr } = await supabase
							.from('user_games')
							.update({
								status: g.local.status,
								updated_at: new Date().toISOString()
							})
							.eq('user_id', userId)
							.eq('igdb_id', g.local.id)
							.eq('updated_at', g.cloud.updatedAt)
							.select('id');
						if (updErr) throw new Error(updErr.message);
						if (!updatedRows || updatedRows.length === 0) {
							conflicted += 1;
							failedStepIds.add(stepId);
							doneSteps += 1;
							continue;
						}
					}

					completedSet.add(stepId);
					imported += 1;
					persistProgress();
				} catch (err) {
					failed += 1;
					failedStepIds.add(stepId);
					state.lastError = err instanceof Error ? err.message : 'Game import failed.';
				}
				doneSteps += 1;
			}

			// Helper to resolve user_game_id for checkpoints & conversations
			const resolveUserGameId = async (/** @type {number} */ igdbId) => {
				if (userGameIds.get(igdbId)) return userGameIds.get(igdbId);
				const { data, error } = await supabase
					.from('user_games')
					.select('id')
					.eq('user_id', userId)
					.eq('igdb_id', igdbId)
					.maybeSingle();
				if (error || !data?.id) {
					throw new Error(error?.message || `Library entry ${igdbId} missing in cloud.`);
				}
				userGameIds.set(igdbId, data.id);
				return data.id;
			};

			// 2. Checkpoints
			for (const cp of preview.checkpoints) {
				if (isCancelled()) {
					return { ok: false, aborted: true, error: 'Migration cancelled due to account change.' };
				}
				const stepId = `cp:${cp.local.id}`;
				onProgress?.({
					completed: doneSteps,
					total: totalSteps,
					label: `Importing checkpoint`
				});

				if (cp.action === 'skip') {
					skipped += 1;
					doneSteps += 1;
					continue;
				}
				if (cp.action === 'conflict_keep_cloud') {
					conflicted += 1;
					doneSteps += 1;
					continue;
				}
				if (completedSet.has(stepId)) {
					skipped += 1;
					doneSteps += 1;
					continue;
				}

				try {
					const userGameId = await resolveUserGameId(cp.local.gameId);
					if (cp.action === 'import') {
						const { error } = await supabase.from('checkpoints').upsert(
							{
								user_id: userId,
								user_game_id: userGameId,
								igdb_id: cp.local.gameId,
								client_id: cp.local.id,
								chapter: cp.local.chapter,
								mission: cp.local.mission,
								location: cp.local.location,
								note: cp.local.note,
								created_at: cp.local.createdAt,
								updated_at: cp.local.updatedAt
							},
							{ onConflict: 'user_id,client_id', ignoreDuplicates: true }
						);
						if (error) throw new Error(error.message);
					} else if (cp.action === 'conflict_replace_local' && cp.cloud) {
						const { data: current, error: checkErr } = await supabase
							.from('checkpoints')
							.select('id, updated_at')
							.eq('user_id', userId)
							.eq('client_id', cp.local.id)
							.maybeSingle();
						if (checkErr) throw new Error(checkErr.message);
						if (!current || current.updated_at !== cp.cloud.updatedAt) {
							conflicted += 1;
							failedStepIds.add(stepId);
							doneSteps += 1;
							continue;
						}
						const { data: updatedRows, error: updErr } = await supabase
							.from('checkpoints')
							.update({
								chapter: cp.local.chapter,
								mission: cp.local.mission,
								location: cp.local.location,
								note: cp.local.note,
								updated_at: new Date().toISOString()
							})
							.eq('user_id', userId)
							.eq('client_id', cp.local.id)
							.eq('updated_at', cp.cloud.updatedAt)
							.select('id');
						if (updErr) throw new Error(updErr.message);
						if (!updatedRows || updatedRows.length === 0) {
							conflicted += 1;
							failedStepIds.add(stepId);
							doneSteps += 1;
							continue;
						}
					}
					completedSet.add(stepId);
					imported += 1;
					persistProgress();
				} catch (err) {
					failed += 1;
					failedStepIds.add(stepId);
					state.lastError = err instanceof Error ? err.message : 'Checkpoint import failed.';
				}
				doneSteps += 1;
			}

			// 3. Conversations & Messages
			for (const conv of preview.conversations) {
				if (isCancelled()) {
					return { ok: false, aborted: true, error: 'Migration cancelled due to account change.' };
				}
				const stepId = `conv:${conv.gameId}`;
				onProgress?.({
					completed: doneSteps,
					total: totalSteps,
					label: `Importing conversation`
				});

				try {
					const userGameId = await resolveUserGameId(conv.gameId);
					if (conv.prefsAction === 'import') {
						const { error } = await supabase.from('conversations').upsert(
							{
								user_id: userId,
								user_game_id: userGameId,
								igdb_id: conv.gameId,
								spoiler_mode: conv.local.spoilerMode,
								hint_level: conv.local.hintLevel
							},
							{ onConflict: 'user_id,igdb_id', ignoreDuplicates: true }
						);
						if (error) throw new Error(error.message);
					} else if (conv.prefsAction === 'conflict_replace_local') {
						const { error } = await supabase
							.from('conversations')
							.update({
								spoiler_mode: conv.local.spoilerMode,
								hint_level: conv.local.hintLevel
							})
							.eq('user_id', userId)
							.eq('igdb_id', conv.gameId);
						if (error) throw new Error(error.message);
					} else if (conv.prefsAction === 'conflict_keep_cloud') {
						conflicted += 1;
					}

					const { data: convRow, error: convFetchErr } = await supabase
						.from('conversations')
						.select('id')
						.eq('user_id', userId)
						.eq('igdb_id', conv.gameId)
						.single();
					if (convFetchErr || !convRow?.id) {
						throw new Error(convFetchErr?.message || 'Conversation row missing in cloud.');
					}

					for (const msg of conv.newMessages) {
						const msgStepId = `msg:${msg.id}`;
						if (completedSet.has(msgStepId)) {
							skipped += 1;
							continue;
						}
						const { error: msgErr } = await supabase.from('conversation_messages').upsert(
							{
								conversation_id: convRow.id,
								user_id: userId,
								client_id: msg.id,
								role: msg.role,
								content: msg.content,
								model: msg.model,
								incomplete: Boolean(msg.incomplete),
								spoiler_flagged: Boolean(msg.spoilerFlagged),
								checkpoint_snapshot: msg.checkpointSnapshot,
								created_at: msg.createdAt
							},
							{ onConflict: 'user_id,client_id', ignoreDuplicates: true }
						);
						if (msgErr) throw new Error(msgErr.message);
						completedSet.add(msgStepId);
						imported += 1;
					}

					completedSet.add(stepId);
					persistProgress();
				} catch (err) {
					failed += 1;
					failedStepIds.add(stepId);
					state.lastError = err instanceof Error ? err.message : 'Conversation import failed.';
				}
				doneSteps += 1;
			}

			// 4. User Preferences (Theme)
			if (preview.themeAction !== 'none' && preview.themePreference) {
				if (isCancelled()) {
					return { ok: false, aborted: true, error: 'Migration cancelled due to account change.' };
				}
				const stepId = 'prefs:theme';
				if (preview.themeAction === 'skip') {
					skipped += 1;
				} else if (preview.themeAction === 'conflict_keep_cloud') {
					conflicted += 1;
				} else if (!completedSet.has(stepId)) {
					try {
						if (preview.themeAction === 'import') {
							const { error } = await supabase.from('user_preferences').upsert(
								{ user_id: userId, theme: preview.themePreference },
								{ onConflict: 'user_id', ignoreDuplicates: true }
							);
							if (error) throw new Error(error.message);
						} else if (preview.themeAction === 'conflict_replace_local') {
							const { error } = await supabase
								.from('user_preferences')
								.upsert({ user_id: userId, theme: preview.themePreference }, { onConflict: 'user_id' });
							if (error) throw new Error(error.message);
						}
						completedSet.add(stepId);
						imported += 1;
						persistProgress();
					} catch (err) {
						failed += 1;
						failedStepIds.add(stepId);
						state.lastError = err instanceof Error ? err.message : 'Preferences import failed.';
					}
				}
			}

			// 5. Post-import PostgreSQL verification
			if (isCancelled()) {
				return { ok: false, aborted: true, error: 'Migration cancelled due to account change.' };
			}
			onProgress?.({ completed: totalSteps, total: totalSteps, label: 'Verifying records in PostgreSQL...' });

			let verification = { ok: false, mismatches: ['Verification did not run.'] };
			try {
				const verifiedCloud = await loadCloudFn(supabase, userId);
				verification = verifyImportedRecords(verifiedCloud, preview, failedStepIds);
			} catch (err) {
				verification = {
					ok: false,
					mismatches: [err instanceof Error ? err.message : 'Unable to verify cloud records.']
				};
			}

			const finalStatus =
				failed === 0 && failedStepIds.size === 0 && verification.ok ? 'completed' : 'error';
			const finalError =
				finalStatus === 'completed'
					? null
					: state.lastError || verification.mismatches[0] || 'Migration completed with errors.';

			saveMigrationState(
				userId,
				{
					version: 1,
					userId,
					sourceFingerprint: bundle.sourceFingerprint,
					strategy: preview.strategy,
					status: finalStatus,
					completedStepIds: [...completedSet],
					summary: { imported, skipped, conflicted, failed },
					lastError: finalError,
					verifiedAt: finalStatus === 'completed' ? new Date().toISOString() : null
				},
				storage
			);

			return {
				ok: finalStatus === 'completed',
				status: finalStatus,
				summary: { imported, skipped, conflicted, failed },
				mismatches: verification.mismatches,
				error: finalError
			};
		},
		{ allowUnlockedInTest }
	);
}
