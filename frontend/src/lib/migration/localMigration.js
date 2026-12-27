/**
 * Read-only legacy/guest localStorage detection, deterministic normalization,
 * stable client_id generation, source fingerprinting, and conflict preview builder.
 *
 * Never mutates or deletes original v1, v2, v3, v3:user:<id>, or `cpt` records.
 */

import {
	CHECKPOINT_LIMITS,
	LIBRARY_SCHEMA_VERSION_V1,
	LIBRARY_SCHEMA_VERSION_V2,
	LIBRARY_SCHEMA_VERSION_V3,
	LIBRARY_STORAGE_KEY_V1,
	LIBRARY_STORAGE_KEY_V2,
	LIBRARY_STORAGE_KEY_V3,
	MAX_CONVERSATION_MESSAGES,
	VALID_HINT_LEVELS,
	VALID_SPOILER_MODES,
	VALID_STATUSES,
	getScopedLibraryStorageKey,
	normalizeEntry
} from '#lib/stores/storageAdapter.js';

/**
 * @typedef {import('#lib/stores/storageAdapter.js').LibraryEntry} LibraryEntry
 * @typedef {import('#lib/stores/storageAdapter.js').Checkpoint} Checkpoint
 * @typedef {import('#lib/stores/storageAdapter.js').ConversationThread} ConversationThread
 * @typedef {import('#lib/stores/storageAdapter.js').ConversationMessage} ConversationMessage
 * @typedef {import('#lib/stores/storageAdapter.js').StorageLike} StorageLike
 * @typedef {'keep_cloud' | 'replace_local'} ConflictStrategy
 */

/**
 * Deterministic SHA-256 hex digest using Web Crypto (`crypto.subtle`).
 * @param {string} input
 * @returns {Promise<string>}
 */
export async function sha256Hex(input) {
	const bytes = new TextEncoder().encode(input);
	const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
	return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * @param {unknown} raw
 * @param {number} maxLen
 * @returns {string | null}
 */
function cleanText(raw, maxLen) {
	if (typeof raw !== 'string') return null;
	const trimmed = raw.trim();
	return trimmed ? trimmed.slice(0, maxLen) : null;
}

/**
 * Normalize a legacy checkpoint record, generating a deterministic client_id if missing.
 * @param {unknown} raw
 * @param {Set<number>} validGameIds
 * @returns {Promise<Checkpoint | null>}
 */
async function normalizeLegacyCheckpoint(raw, validGameIds) {
	if (!raw || typeof raw !== 'object') return null;
	const item = /** @type {Record<string, unknown>} */ (raw);
	if (typeof item.gameId !== 'number' || !validGameIds.has(item.gameId)) return null;

	const chapter = cleanText(item.chapter, CHECKPOINT_LIMITS.chapter);
	const mission = cleanText(item.mission, CHECKPOINT_LIMITS.mission);
	const location = cleanText(item.location, CHECKPOINT_LIMITS.location);
	const note = cleanText(item.note, CHECKPOINT_LIMITS.note);
	if (!chapter && !mission && !location && !note) return null;

	const createdAt =
		typeof item.createdAt === 'string' && !Number.isNaN(Date.parse(item.createdAt))
			? item.createdAt
			: new Date(0).toISOString();
	const updatedAt =
		typeof item.updatedAt === 'string' && !Number.isNaN(Date.parse(item.updatedAt))
			? item.updatedAt
			: createdAt;

	const id =
		typeof item.id === 'string' && item.id.trim()
			? item.id.trim().slice(0, 100)
			: `cp_legacy_${item.gameId}_${(
					await sha256Hex(
						`${createdAt}|${chapter ?? ''}|${mission ?? ''}|${location ?? ''}|${note ?? ''}`
					)
				).slice(0, 24)}`;

	return {
		id,
		gameId: item.gameId,
		chapter,
		mission,
		location,
		note,
		createdAt,
		updatedAt
	};
}

/**
 * Normalize a legacy conversation thread, generating deterministic message IDs if missing
 * and preserving chronological ordering.
 * @param {number} gameId
 * @param {unknown} rawThread
 * @returns {Promise<{ thread: ConversationThread | null, malformedMessages: number }>}
 */
async function normalizeLegacyThread(gameId, rawThread) {
	if (!rawThread || typeof rawThread !== 'object') {
		return { thread: null, malformedMessages: 0 };
	}
	const item = /** @type {Record<string, unknown>} */ (rawThread);
	const spoilerMode =
		typeof item.spoilerMode === 'string' && VALID_SPOILER_MODES.includes(item.spoilerMode)
			? /** @type {'strict' | 'standard'} */ (item.spoilerMode)
			: 'strict';
	const hintLevel =
		typeof item.hintLevel === 'string' && VALID_HINT_LEVELS.includes(item.hintLevel)
			? /** @type {'nudge' | 'guided' | 'direct'} */ (item.hintLevel)
			: 'nudge';

	const rawMessages = Array.isArray(item.messages) ? item.messages : [];
	/** @type {ConversationMessage[]} */
	const messages = [];
	const seenIds = new Set();
	let malformedMessages = 0;

	for (let index = 0; index < rawMessages.length; index += 1) {
		const rawMsg = rawMessages[index];
		if (!rawMsg || typeof rawMsg !== 'object') {
			malformedMessages += 1;
			continue;
		}
		const msg = /** @type {Record<string, unknown>} */ (rawMsg);
		if (msg.role !== 'user' && msg.role !== 'assistant') {
			malformedMessages += 1;
			continue;
		}
		if (typeof msg.content !== 'string' || !msg.content.trim()) {
			malformedMessages += 1;
			continue;
		}
		const createdAt =
			typeof msg.createdAt === 'string' && !Number.isNaN(Date.parse(msg.createdAt))
				? msg.createdAt
				: new Date(index * 1000).toISOString();
		const content = msg.content.trim().slice(0, 4000);
		const id =
			typeof msg.id === 'string' && msg.id.trim()
				? msg.id.trim().slice(0, 100)
				: `msg_legacy_${gameId}_${index}_${(
						await sha256Hex(`${msg.role}|${createdAt}|${content}`)
					).slice(0, 24)}`;

		if (seenIds.has(id)) continue;
		seenIds.add(id);

		messages.push({
			id,
			role: msg.role,
			content,
			createdAt,
			model: typeof msg.model === 'string' ? msg.model : null,
			incomplete: Boolean(msg.incomplete),
			spoilerFlagged: Boolean(msg.spoilerFlagged),
			checkpointSnapshot:
				msg.checkpointSnapshot && typeof msg.checkpointSnapshot === 'object'
					? /** @type {any} */ (msg.checkpointSnapshot)
					: null
		});
	}

	messages.sort((a, b) => {
		const timeCmp = a.createdAt.localeCompare(b.createdAt);
		return timeCmp !== 0 ? timeCmp : a.id.localeCompare(b.id);
	});

	return {
		malformedMessages,
		thread: {
			gameId,
			spoilerMode,
			hintLevel,
			messages: messages.slice(-MAX_CONVERSATION_MESSAGES)
		}
	};
}

/**
 * Parse a single localStorage snapshot payload without modifying storage.
 * @param {string | null} raw
 * @param {1 | 2 | 3} expectedVersion
 */
async function parseSnapshot(raw, expectedVersion) {
	if (raw === null) return null;
	try {
		const parsed = JSON.parse(raw);
		if (!parsed || typeof parsed !== 'object' || parsed.version !== expectedVersion) {
			return { corrupted: true, entries: [], checkpoints: [], conversations: {}, skippedMalformed: 0 };
		}
		const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
		/** @type {LibraryEntry[]} */
		const entries = [];
		const seenGames = new Set();
		let skippedMalformed = 0;

		for (const item of rawItems) {
			const norm = normalizeEntry(item);
			if (!norm) {
				skippedMalformed += 1;
				continue;
			}
			if (seenGames.has(norm.id)) continue;
			seenGames.add(norm.id);
			entries.push(norm);
		}

		const validGameIds = new Set(entries.map((e) => e.id));
		/** @type {Checkpoint[]} */
		const checkpoints = [];
		const seenCps = new Set();

		if (expectedVersion >= 2 && Array.isArray(parsed.checkpoints)) {
			for (const cp of parsed.checkpoints) {
				const normCp = await normalizeLegacyCheckpoint(cp, validGameIds);
				if (!normCp) {
					skippedMalformed += 1;
					continue;
				}
				if (seenCps.has(normCp.id)) continue;
				seenCps.add(normCp.id);
				checkpoints.push(normCp);
			}
		}

		/** @type {Record<string, ConversationThread>} */
		const conversations = {};
		if (
			expectedVersion === 3 &&
			parsed.conversations &&
			typeof parsed.conversations === 'object'
		) {
			for (const [key, rawThread] of Object.entries(parsed.conversations)) {
				const gameId = Number(key);
				if (!Number.isInteger(gameId) || !validGameIds.has(gameId)) {
					skippedMalformed += 1;
					continue;
				}
				const { thread, malformedMessages } = await normalizeLegacyThread(gameId, rawThread);
				skippedMalformed += malformedMessages;
				if (thread) {
					conversations[String(gameId)] = thread;
				}
			}
		}

		return { corrupted: false, entries, checkpoints, conversations, skippedMalformed };
	} catch {
		return { corrupted: true, entries: [], checkpoints: [], conversations: {}, skippedMalformed: 0 };
	}
}

/**
 * Detect and normalize eligible localStorage records for `userId` in read-only mode.
 * - Never reads another authenticated user's `checkpoint_ai_library_v3:user:*` key.
 * - Picks ONLY the highest non-corrupted guest version (`v3` > `v2` > `v1`) so
 *   backup snapshots are never imported multiple times as duplicates.
 *
 * @param {string} userId
 * @param {StorageLike | null} [storage]
 */
export async function detectLocalMigrationBundle(
	userId,
	storage = typeof window !== 'undefined' ? window.localStorage : null
) {
	if (!storage || !userId) {
		return {
			hasData: false,
			sources: [],
			entries: /** @type {LibraryEntry[]} */ ([]),
			checkpoints: /** @type {Checkpoint[]} */ ([]),
			conversations: /** @type {Record<string, ConversationThread>} */ ({}),
			themePreference: /** @type {'light' | 'dark' | null} */ (null),
			skippedMalformed: 0,
			corruptedSources: /** @type {string[]} */ ([]),
			sourceFingerprint: ''
		};
	}

	/** @type {string[]} */
	const sources = [];
	/** @type {string[]} */
	const corruptedSources = [];
	let skippedMalformed = 0;

	/** @type {Map<number, LibraryEntry>} */
	const entriesMap = new Map();
	/** @type {Map<string, Checkpoint>} */
	const checkpointsMap = new Map();
	/** @type {Record<string, ConversationThread>} */
	const conversations = {};

	/** @param {Awaited<ReturnType<typeof parseSnapshot>>} parsed @param {string} label */
	const mergeParsed = (parsed, label) => {
		if (!parsed) return false;
		if (parsed.corrupted) {
			corruptedSources.push(label);
			return false;
		}
		skippedMalformed += parsed.skippedMalformed;
		if (
			parsed.entries.length === 0 &&
			parsed.checkpoints.length === 0 &&
			Object.keys(parsed.conversations).length === 0
		) {
			return false;
		}
		sources.push(label);
		for (const entry of parsed.entries) {
			if (!entriesMap.has(entry.id)) {
				entriesMap.set(entry.id, entry);
			}
		}
		for (const cp of parsed.checkpoints) {
			if (!checkpointsMap.has(cp.id)) {
				checkpointsMap.set(cp.id, cp);
			}
		}
		for (const [gid, thread] of Object.entries(parsed.conversations)) {
			if (!conversations[gid]) {
				conversations[gid] = thread;
			}
		}
		return true;
	};

	// 1. Current user's Phase 2 local records (never reads other users' keys)
	const userKey = getScopedLibraryStorageKey(userId);
	try {
		const rawUser = storage.getItem(userKey);
		mergeParsed(await parseSnapshot(rawUser, LIBRARY_SCHEMA_VERSION_V3), 'account-local-v3');
	} catch {
		corruptedSources.push('account-local-v3');
	}

	// 2. Unclaimed guest records: highest non-corrupted schema version ONLY (v3 > v2 > v1)
	const guestCandidates = [
		{ key: LIBRARY_STORAGE_KEY_V3, version: /** @type {const} */ (3), label: 'guest-v3' },
		{ key: LIBRARY_STORAGE_KEY_V2, version: /** @type {const} */ (2), label: 'guest-v2' },
		{ key: LIBRARY_STORAGE_KEY_V1, version: /** @type {const} */ (1), label: 'guest-v1' }
	];

	for (const candidate of guestCandidates) {
		try {
			const raw = storage.getItem(candidate.key);
			if (raw === null) continue;
			const parsed = await parseSnapshot(raw, candidate.version);
			if (parsed && !parsed.corrupted) {
				mergeParsed(parsed, candidate.label);
				break; // Stop after highest valid guest snapshot to avoid duplicate imports
			}
			if (parsed?.corrupted) {
				corruptedSources.push(candidate.label);
			}
		} catch {
			corruptedSources.push(candidate.label);
		}
	}

	/** @type {'light' | 'dark' | null} */
	let themePreference = null;
	try {
		const rawTheme = storage.getItem('cpt');
		if (rawTheme === 'light' || rawTheme === 'dark') {
			themePreference = rawTheme;
		}
	} catch {
		// Ignore theme read errors
	}

	const entries = [...entriesMap.values()].sort((a, b) => a.id - b.id);
	const checkpoints = [...checkpointsMap.values()].sort((a, b) => {
		const cmp = a.createdAt.localeCompare(b.createdAt);
		return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
	});

	const hasData =
		entries.length > 0 || checkpoints.length > 0 || Object.keys(conversations).length > 0;

	const fingerprintPayload = JSON.stringify({
		entries: entries.map((e) => [e.id, e.status, e.updatedAt]),
		checkpoints: checkpoints.map((c) => [c.id, c.gameId, c.updatedAt]),
		conversations: Object.entries(conversations)
			.sort(([a], [b]) => a.localeCompare(b))
			.map(([gid, t]) => [gid, t.spoilerMode, t.hintLevel, t.messages.map((m) => m.id)]),
		themePreference
	});

	return {
		hasData,
		sources,
		entries,
		checkpoints,
		conversations,
		themePreference,
		skippedMalformed,
		corruptedSources,
		sourceFingerprint: hasData ? await sha256Hex(fingerprintPayload) : ''
	};
}

/**
 * Build a deterministic migration preview comparing local records against current cloud state.
 * Defaults to preserving existing cloud records whenever a conflict exists.
 *
 * @param {Awaited<ReturnType<typeof detectLocalMigrationBundle>>} bundle
 * @param {{
 *   entries: LibraryEntry[],
 *   checkpoints: Checkpoint[],
 *   conversations: Record<string, ConversationThread>,
 *   preferences?: { theme?: string | null } | null
 * }} cloudState
 * @param {ConflictStrategy} [strategy]
 */
export function buildMigrationPreview(bundle, cloudState, strategy = 'keep_cloud') {
	const cloudGamesById = new Map(cloudState.entries.map((e) => [e.id, e]));
	const cloudCpsById = new Map(cloudState.checkpoints.map((c) => [c.id, c]));

	/** @type {{ local: LibraryEntry, cloud: LibraryEntry | null, action: 'import' | 'skip' | 'conflict_keep_cloud' | 'conflict_replace_local' }[]} */
	const games = [];
	for (const local of bundle.entries) {
		const cloud = cloudGamesById.get(local.id) ?? null;
		if (!cloud) {
			games.push({ local, cloud: null, action: 'import' });
		} else if (cloud.status === local.status) {
			games.push({ local, cloud, action: 'skip' });
		} else {
			games.push({
				local,
				cloud,
				action: strategy === 'replace_local' ? 'conflict_replace_local' : 'conflict_keep_cloud'
			});
		}
	}

	/** @type {{ local: Checkpoint, cloud: Checkpoint | null, action: 'import' | 'skip' | 'conflict_keep_cloud' | 'conflict_replace_local' }[]} */
	const checkpoints = [];
	for (const local of bundle.checkpoints) {
		const cloud = cloudCpsById.get(local.id) ?? null;
		if (!cloud) {
			checkpoints.push({ local, cloud: null, action: 'import' });
		} else if (
			cloud.chapter === local.chapter &&
			cloud.mission === local.mission &&
			cloud.location === local.location &&
			cloud.note === local.note
		) {
			checkpoints.push({ local, cloud, action: 'skip' });
		} else {
			checkpoints.push({
				local,
				cloud,
				action: strategy === 'replace_local' ? 'conflict_replace_local' : 'conflict_keep_cloud'
			});
		}
	}

	/** @type {{ gameId: number, local: ConversationThread, cloud: ConversationThread | null, newMessages: ConversationMessage[], prefsAction: 'import' | 'skip' | 'conflict_keep_cloud' | 'conflict_replace_local' }[]} */
	const conversations = [];
	let totalNewMessages = 0;
	let totalSkippedMessages = 0;

	for (const [gidKey, localThread] of Object.entries(bundle.conversations)) {
		const gameId = Number(gidKey);
		const cloudThread = cloudState.conversations[gidKey] ?? null;
		const cloudMsgIds = new Set((cloudThread?.messages ?? []).map((m) => m.id));
		const newMessages = localThread.messages.filter((m) => !cloudMsgIds.has(m.id));
		totalNewMessages += newMessages.length;
		totalSkippedMessages += localThread.messages.length - newMessages.length;

		let prefsAction = /** @type {'import' | 'skip' | 'conflict_keep_cloud' | 'conflict_replace_local'} */ ('import');
		if (cloudThread) {
			if (
				cloudThread.spoilerMode === localThread.spoilerMode &&
				cloudThread.hintLevel === localThread.hintLevel
			) {
				prefsAction = 'skip';
			} else {
				prefsAction =
					strategy === 'replace_local' ? 'conflict_replace_local' : 'conflict_keep_cloud';
			}
		}

		if (newMessages.length > 0 || prefsAction !== 'skip') {
			conversations.push({
				gameId,
				local: localThread,
				cloud: cloudThread,
				newMessages,
				prefsAction
			});
		}
	}

	const cloudTheme = cloudState.preferences?.theme ?? null;
	let themeAction = /** @type {'none' | 'import' | 'skip' | 'conflict_keep_cloud' | 'conflict_replace_local'} */ ('none');
	if (bundle.themePreference) {
		if (!cloudTheme || cloudTheme === 'system') {
			themeAction = 'import';
		} else if (cloudTheme === bundle.themePreference) {
			themeAction = 'skip';
		} else {
			themeAction =
				strategy === 'replace_local' ? 'conflict_replace_local' : 'conflict_keep_cloud';
		}
	}

	const conflictCount =
		games.filter((g) => g.action.startsWith('conflict_')).length +
		checkpoints.filter((c) => c.action.startsWith('conflict_')).length +
		conversations.filter((c) => c.prefsAction.startsWith('conflict_')).length +
		(themeAction.startsWith('conflict_') ? 1 : 0);

	const importCount =
		games.filter((g) => g.action === 'import').length +
		checkpoints.filter((c) => c.action === 'import').length +
		totalNewMessages +
		(themeAction === 'import' ? 1 : 0);

	const skipCount =
		games.filter((g) => g.action === 'skip').length +
		checkpoints.filter((c) => c.action === 'skip').length +
		totalSkippedMessages +
		(themeAction === 'skip' ? 1 : 0);

	return {
		strategy,
		games,
		checkpoints,
		conversations,
		themePreference: bundle.themePreference,
		themeAction,
		counts: {
			games: bundle.entries.length,
			checkpoints: bundle.checkpoints.length,
			conversations: Object.keys(bundle.conversations).length,
			messages: Object.values(bundle.conversations).reduce((acc, t) => acc + t.messages.length, 0),
			importCount,
			skipCount,
			conflictCount,
			skippedMalformed: bundle.skippedMalformed
		}
	};
}
