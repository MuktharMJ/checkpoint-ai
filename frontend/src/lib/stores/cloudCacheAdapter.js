/**
 * Separate cloud cache & durable pending-write queue (`checkpoint_ai_cloud_cache_v1:user:<id>`).
 * Keeps pre-existing guest (`checkpoint_ai_library_v3`) and local-only per-user
 * records (`checkpoint_ai_library_v3:user:<id>`) completely untouched.
 */

import {
	appendConversationMessageCloud,
	clearConversationMessagesCloud,
	deleteCheckpointCloud,
	deleteUserGameCloud,
	upsertCheckpointCloud,
	upsertConversationCloud,
	upsertUserGameCloud
} from '#lib/repositories/cloudRepository.js';

export const CLOUD_CACHE_KEY_PREFIX = 'checkpoint_ai_cloud_cache_v1:user:';

/**
 * @typedef {import('./storageAdapter.js').LibraryEntry} LibraryEntry
 * @typedef {import('./storageAdapter.js').Checkpoint} Checkpoint
 * @typedef {import('./storageAdapter.js').ConversationThread} ConversationThread
 * @typedef {import('./storageAdapter.js').StorageLike} StorageLike
 */

/**
 * @param {string} userId
 * @returns {string}
 */
export function getCloudCacheStorageKey(userId) {
	return `${CLOUD_CACHE_KEY_PREFIX}${userId.trim()}`;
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
export function loadCloudCache(userId, storage = getDefaultStorage()) {
	if (!storage || !userId) {
		return {
			snapshot: { entries: [], checkpoints: [], conversations: {} },
			pendingOps: [],
			lastSyncedAt: null
		};
	}

	try {
		const raw = storage.getItem(getCloudCacheStorageKey(userId));
		if (!raw) {
			return {
				snapshot: { entries: [], checkpoints: [], conversations: {} },
				pendingOps: [],
				lastSyncedAt: null
			};
		}
		const parsed = JSON.parse(raw);
		if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) {
			return {
				snapshot: { entries: [], checkpoints: [], conversations: {} },
				pendingOps: [],
				lastSyncedAt: null
			};
		}
		return {
			snapshot: {
				entries: Array.isArray(parsed.snapshot?.entries) ? parsed.snapshot.entries : [],
				checkpoints: Array.isArray(parsed.snapshot?.checkpoints) ? parsed.snapshot.checkpoints : [],
				conversations:
					parsed.snapshot?.conversations && typeof parsed.snapshot.conversations === 'object'
						? parsed.snapshot.conversations
						: {}
			},
			pendingOps: Array.isArray(parsed.pendingOps) ? parsed.pendingOps : [],
			lastSyncedAt: typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : null
		};
	} catch {
		return {
			snapshot: { entries: [], checkpoints: [], conversations: {} },
			pendingOps: [],
			lastSyncedAt: null
		};
	}
}

/**
 * @param {string} userId
 * @param {{
 *   snapshot: { entries: LibraryEntry[], checkpoints: Checkpoint[], conversations: Record<string, ConversationThread> },
 *   pendingOps: any[],
 *   lastSyncedAt: string | null
 * }} state
 * @param {StorageLike | null} [storage]
 * @returns {{ ok: boolean, error: string | null }}
 */
export function saveCloudCache(userId, state, storage = getDefaultStorage()) {
	if (!storage || !userId) return { ok: true, error: null };
	try {
		storage.setItem(
			getCloudCacheStorageKey(userId),
			JSON.stringify({
				version: 1,
				lastSyncedAt: state.lastSyncedAt,
				snapshot: state.snapshot,
				pendingOps: state.pendingOps
			})
		);
		return { ok: true, error: null };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : 'Unable to persist cloud cache locally.'
		};
	}
}

/**
 * Replay still-pending durable operations on top of authoritative PostgreSQL state
 * so failed local writes are never overwritten by a stale or subsequent hydration.
 * @param {{
 *   entries: LibraryEntry[],
 *   checkpoints: Checkpoint[],
 *   conversations: Record<string, ConversationThread>
 * }} baseState
 * @param {any[]} pendingOps
 */
export function applyPendingOpsToState(baseState, pendingOps) {
	let entries = [...baseState.entries];
	let checkpoints = [...baseState.checkpoints];
	/** @type {Record<string, ConversationThread>} */
	const conversations = structuredClone(baseState.conversations);

	for (const op of pendingOps) {
		if (!op || typeof op !== 'object') continue;
		if (op.type === 'upsert_game' && op.entry) {
			const idx = entries.findIndex((e) => e.id === op.entry.id);
			if (idx >= 0) {
				entries[idx] = op.entry;
			} else {
				entries = [op.entry, ...entries];
			}
		} else if (op.type === 'delete_game') {
			entries = entries.filter((e) => e.id !== op.igdbId);
			checkpoints = checkpoints.filter((c) => c.gameId !== op.igdbId);
			delete conversations[String(op.igdbId)];
		} else if (op.type === 'upsert_checkpoint' && op.checkpoint) {
			const idx = checkpoints.findIndex((c) => c.id === op.checkpoint.id);
			if (idx >= 0) {
				checkpoints[idx] = op.checkpoint;
			} else {
				checkpoints = [op.checkpoint, ...checkpoints];
			}
		} else if (op.type === 'delete_checkpoint') {
			checkpoints = checkpoints.filter((c) => c.id !== op.checkpointId);
		} else if (op.type === 'upsert_conversation_prefs') {
			const key = String(op.igdbId);
			const existing = conversations[key] ?? {
				gameId: op.igdbId,
				spoilerMode: 'strict',
				hintLevel: 'nudge',
				messages: []
			};
			conversations[key] = {
				...existing,
				spoilerMode: op.spoilerMode,
				hintLevel: op.hintLevel
			};
		} else if (op.type === 'append_message' && op.message) {
			const key = String(op.igdbId);
			const existing = conversations[key] ?? {
				gameId: op.igdbId,
				spoilerMode: op.spoilerMode ?? 'strict',
				hintLevel: op.hintLevel ?? 'nudge',
				messages: []
			};
			if (!existing.messages.some((m) => m.id === op.message.id)) {
				conversations[key] = {
					...existing,
					messages: [...existing.messages, op.message]
				};
			}
		} else if (op.type === 'clear_conversation') {
			const key = String(op.igdbId);
			if (conversations[key]) {
				conversations[key] = {
					...conversations[key],
					messages: []
				};
			}
		}
	}

	return { entries, checkpoints, conversations };
}

/**
 * Flush durable pending operations sequentially against Supabase PostgreSQL.
 * Stops on the first failure so remaining operations stay queued for explicit retry.
 * @param {any} supabase
 * @param {string} userId
 * @param {any[]} pendingOps
 * @param {{
 *   upsertUserGame?: typeof upsertUserGameCloud,
 *   deleteUserGame?: typeof deleteUserGameCloud,
 *   upsertCheckpoint?: typeof upsertCheckpointCloud,
 *   deleteCheckpoint?: typeof deleteCheckpointCloud,
 *   upsertConversation?: typeof upsertConversationCloud,
 *   appendMessage?: typeof appendConversationMessageCloud,
 *   clearConversation?: typeof clearConversationMessagesCloud
 * }} [repo]
 * @returns {Promise<{ ok: boolean, remainingOps: any[], error: string | null }>}
 */
export async function flushPendingOps(supabase, userId, pendingOps, repo = {}) {
	const upsertGame = repo.upsertUserGame ?? upsertUserGameCloud;
	const deleteGame = repo.deleteUserGame ?? deleteUserGameCloud;
	const upsertCp = repo.upsertCheckpoint ?? upsertCheckpointCloud;
	const deleteCp = repo.deleteCheckpoint ?? deleteCheckpointCloud;
	const upsertConv = repo.upsertConversation ?? upsertConversationCloud;
	const appendMsg = repo.appendMessage ?? appendConversationMessageCloud;
	const clearConv = repo.clearConversation ?? clearConversationMessagesCloud;

	const remaining = [...pendingOps];

	while (remaining.length > 0) {
		const op = remaining[0];
		try {
			if (op.type === 'upsert_game' && op.entry) {
				await upsertGame(supabase, userId, {
					igdbId: op.entry.id,
					status: op.entry.status,
					addedAt: op.entry.addedAt,
					updatedAt: op.entry.updatedAt
				});
			} else if (op.type === 'delete_game') {
				await deleteGame(supabase, userId, op.igdbId);
			} else if (op.type === 'upsert_checkpoint' && op.checkpoint) {
				await upsertCp(supabase, userId, op.checkpoint);
			} else if (op.type === 'delete_checkpoint') {
				await deleteCp(supabase, userId, op.checkpointId);
			} else if (op.type === 'upsert_conversation_prefs') {
				await upsertConv(supabase, userId, {
					igdbId: op.igdbId,
					spoilerMode: op.spoilerMode,
					hintLevel: op.hintLevel
				});
			} else if (op.type === 'append_message' && op.message) {
				await appendMsg(supabase, userId, {
					igdbId: op.igdbId,
					spoilerMode: op.spoilerMode,
					hintLevel: op.hintLevel,
					message: op.message
				});
			} else if (op.type === 'clear_conversation') {
				await clearConv(supabase, userId, op.igdbId);
			}
			remaining.shift();
		} catch (err) {
			return {
				ok: false,
				remainingOps: remaining,
				error: err instanceof Error ? err.message : 'Cloud sync failed.'
			};
		}
	}

	return { ok: true, remainingOps: [], error: null };
}

/**
 * Determine whether libraryStore.init() can safely skip re-hydration.
 * Forced post-migration refreshes bypass the duplicate-init guard.
 * @param {{
 *   initialized: boolean,
 *   force?: boolean,
 *   normalizedUserId: string | null,
 *   activeUserId: string | null,
 *   hasSupabase: boolean,
 *   hadSupabase: boolean
 * }} params
 * @returns {boolean}
 */
export function shouldSkipLibraryInit({
	initialized,
	force = false,
	normalizedUserId,
	activeUserId,
	hasSupabase,
	hadSupabase
}) {
	if (force || !initialized) return false;
	return normalizedUserId === activeUserId && hasSupabase === hadSupabase;
}
