/**
 * Versioned, async-compatible persistence adapter for the personal game library,
 * checkpoint history, and per-game companion conversations.
 * Backed by localStorage in Sprint 04–06; designed to swap to Supabase later.
 */

export const LIBRARY_STORAGE_KEY_V1 = 'checkpoint_ai_library_v1';
export const LIBRARY_STORAGE_KEY_V2 = 'checkpoint_ai_library_v2';
export const LIBRARY_STORAGE_KEY_V3 = 'checkpoint_ai_library_v3';

/**
 * Resolve the storage key for the current user, isolating authenticated accounts
 * from guest/legacy data and from other authenticated users on the same browser.
 * @param {string | null | undefined} [userId]
 * @returns {string}
 */
export function getScopedLibraryStorageKey(userId) {
	if (typeof userId === 'string' && userId.trim()) {
		return `${LIBRARY_STORAGE_KEY_V3}:user:${userId.trim()}`;
	}
	return LIBRARY_STORAGE_KEY_V3;
}
export const LIBRARY_SCHEMA_VERSION_V1 = 1;
export const LIBRARY_SCHEMA_VERSION_V2 = 2;
export const LIBRARY_SCHEMA_VERSION_V3 = 3;

export const VALID_STATUSES = ['playing', 'completed', 'backlog', 'dropped'];
export const VALID_SPOILER_MODES = ['strict', 'standard'];
export const VALID_HINT_LEVELS = ['nudge', 'guided', 'direct'];
export const MAX_CONVERSATION_MESSAGES = 40;

export const CHECKPOINT_LIMITS = {
	chapter: 120,
	mission: 160,
	location: 160,
	note: 1500
};

/**
 * @typedef {'playing' | 'completed' | 'backlog' | 'dropped'} GameStatus
 * @typedef {'strict' | 'standard'} SpoilerMode
 * @typedef {'nudge' | 'guided' | 'direct'} HintLevel
 */

/**
 * @typedef {Object} LibraryEntry
 * @property {number} id
 * @property {string} name
 * @property {string | null} slug
 * @property {string | null} cover_url
 * @property {string | null} cover_url_2x
 * @property {string | null} [artwork_url]
 * @property {string | null} release_date
 * @property {number | null} release_year
 * @property {string[]} genres
 * @property {import('#lib/api.js').PlatformInfo[]} platforms
 * @property {string | null} summary
 * @property {string | null} igdb_url
 * @property {GameStatus} status
 * @property {string} addedAt
 * @property {string} updatedAt
 */

/**
 * @typedef {Object} Checkpoint
 * @property {string} id
 * @property {number} gameId
 * @property {string | null} chapter
 * @property {string | null} mission
 * @property {string | null} location
 * @property {string | null} note
 * @property {string} createdAt
 * @property {string} updatedAt
 */

/**
 * @typedef {Object} CheckpointSnapshot
 * @property {string} id
 * @property {string} recordedAt
 * @property {string | null} chapter
 * @property {string | null} mission
 * @property {string | null} location
 */

/**
 * @typedef {Object} ConversationMessage
 * @property {string} id
 * @property {'user' | 'assistant'} role
 * @property {string} content
 * @property {string} createdAt
 * @property {string | null} model
 * @property {boolean} incomplete
 * @property {boolean} spoilerFlagged
 * @property {string | null} [groundingStatus]
 * @property {string | null} [groundingNote]
 * @property {Array<Record<string, any>>} [citations]
 * @property {CheckpointSnapshot | null} checkpointSnapshot
 */

/**
 * @typedef {Object} ConversationThread
 * @property {number} gameId
 * @property {SpoilerMode} spoilerMode
 * @property {HintLevel} hintLevel
 * @property {ConversationMessage[]} messages
 */

/**
 * @typedef {Object} StorageLike
 * @property {(key: string) => string | null} getItem
 * @property {(key: string, value: string) => void} setItem
 */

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
 * @param {unknown} value
 * @param {number} maxLen
 * @returns {string | null}
 */
function normalizeOptionalText(value, maxLen) {
	if (typeof value !== 'string') return null;
	const trimmed = value.trim();
	if (!trimmed) return null;
	return trimmed.slice(0, maxLen);
}

/**
 * Validate and normalize a raw stored library entry.
 * @param {unknown} raw
 * @returns {LibraryEntry | null}
 */
export function normalizeEntry(raw) {
	if (!raw || typeof raw !== 'object') return null;
	const item = /** @type {Record<string, unknown>} */ (raw);

	if (typeof item.id !== 'number' || !Number.isFinite(item.id) || item.id <= 0) return null;
	if (typeof item.name !== 'string' || !item.name.trim()) return null;

	const status =
		typeof item.status === 'string' && VALID_STATUSES.includes(item.status)
			? /** @type {GameStatus} */ (item.status)
			: 'backlog';

	const nowIso = new Date().toISOString();

	return {
		id: item.id,
		name: item.name,
		slug: typeof item.slug === 'string' ? item.slug : null,
		cover_url: typeof item.cover_url === 'string' ? item.cover_url : null,
		cover_url_2x: typeof item.cover_url_2x === 'string' ? item.cover_url_2x : null,
		artwork_url: typeof item.artwork_url === 'string' ? item.artwork_url : null,
		release_date: typeof item.release_date === 'string' ? item.release_date : null,
		release_year: typeof item.release_year === 'number' ? item.release_year : null,
		genres: Array.isArray(item.genres)
			? item.genres.filter((g) => typeof g === 'string')
			: [],
		platforms: Array.isArray(item.platforms)
			? item.platforms.filter(
					(p) => p && typeof p === 'object' && typeof /** @type {any} */ (p).name === 'string'
				)
			: [],
		summary: typeof item.summary === 'string' ? item.summary : null,
		igdb_url: typeof item.igdb_url === 'string' ? item.igdb_url : null,
		status,
		addedAt: typeof item.addedAt === 'string' ? item.addedAt : nowIso,
		updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : nowIso
	};
}

/**
 * Validate and normalize a raw stored checkpoint record.
 * @param {unknown} raw
 * @returns {Checkpoint | null}
 */
export function normalizeCheckpoint(raw) {
	if (!raw || typeof raw !== 'object') return null;
	const item = /** @type {Record<string, unknown>} */ (raw);

	if (typeof item.id !== 'string' || !item.id.trim()) return null;
	if (typeof item.gameId !== 'number' || !Number.isFinite(item.gameId) || item.gameId <= 0) {
		return null;
	}

	const chapter = normalizeOptionalText(item.chapter, CHECKPOINT_LIMITS.chapter);
	const mission = normalizeOptionalText(item.mission, CHECKPOINT_LIMITS.mission);
	const location = normalizeOptionalText(item.location, CHECKPOINT_LIMITS.location);
	const note = normalizeOptionalText(item.note, CHECKPOINT_LIMITS.note);

	if (!chapter && !mission && !location && !note) return null;

	const nowIso = new Date().toISOString();
	const createdAt = typeof item.createdAt === 'string' ? item.createdAt : nowIso;
	const updatedAt = typeof item.updatedAt === 'string' ? item.updatedAt : createdAt;

	return {
		id: item.id.trim(),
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
 * Validate and normalize a single conversation message.
 * Rejects any role other than 'user' or 'assistant'.
 * @param {unknown} raw
 * @returns {ConversationMessage | null}
 */
export function normalizeConversationMessage(raw) {
	if (!raw || typeof raw !== 'object') return null;
	const item = /** @type {Record<string, unknown>} */ (raw);

	if (typeof item.id !== 'string' || !item.id.trim()) return null;
	if (item.role !== 'user' && item.role !== 'assistant') return null;
	if (typeof item.content !== 'string' || !item.content.trim()) return null;

	let snapshot = null;
	if (item.checkpointSnapshot && typeof item.checkpointSnapshot === 'object') {
		const rawSnap = /** @type {Record<string, unknown>} */ (item.checkpointSnapshot);
		if (typeof rawSnap.id === 'string' && typeof rawSnap.recordedAt === 'string') {
			snapshot = {
				id: rawSnap.id,
				recordedAt: rawSnap.recordedAt,
				chapter: typeof rawSnap.chapter === 'string' ? rawSnap.chapter : null,
				mission: typeof rawSnap.mission === 'string' ? rawSnap.mission : null,
				location: typeof rawSnap.location === 'string' ? rawSnap.location : null
			};
		}
	}

	return {
		id: item.id.trim(),
		role: item.role,
		content: item.content.slice(0, 8000),
		createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
		model: typeof item.model === 'string' ? item.model : null,
		incomplete: Boolean(item.incomplete),
		spoilerFlagged: Boolean(item.spoilerFlagged),
		groundingStatus: typeof item.groundingStatus === 'string' ? item.groundingStatus : null,
		groundingNote: typeof item.groundingNote === 'string' ? item.groundingNote : null,
		citations: Array.isArray(item.citations) ? item.citations : [],
		checkpointSnapshot: snapshot
	};
}

/**
 * @param {unknown[]} rawItems
 * @returns {LibraryEntry[]}
 */
function dedupeEntries(rawItems) {
	/** @type {LibraryEntry[]} */
	const deduped = [];
	const seen = new Set();
	for (const rawItem of rawItems) {
		const normalized = normalizeEntry(rawItem);
		if (normalized && !seen.has(normalized.id)) {
			seen.add(normalized.id);
			deduped.push(normalized);
		}
	}
	return deduped;
}

/**
 * @param {unknown[]} rawCheckpoints
 * @param {Set<number>} validGameIds
 * @returns {Checkpoint[]}
 */
function dedupeCheckpoints(rawCheckpoints, validGameIds) {
	/** @type {Checkpoint[]} */
	const deduped = [];
	const seenIds = new Set();
	for (const rawCp of rawCheckpoints) {
		const normalized = normalizeCheckpoint(rawCp);
		if (normalized && validGameIds.has(normalized.gameId) && !seenIds.has(normalized.id)) {
			seenIds.add(normalized.id);
			deduped.push(normalized);
		}
	}
	return deduped;
}

/**
 * Normalize and deduplicate per-game conversation threads, dropping orphans.
 * @param {unknown} rawConversations
 * @param {Set<number>} validGameIds
 * @returns {Record<string, ConversationThread>}
 */
function dedupeConversations(rawConversations, validGameIds) {
	/** @type {Record<string, ConversationThread>} */
	const result = {};
	if (!rawConversations || typeof rawConversations !== 'object' || Array.isArray(rawConversations)) {
		return result;
	}

	const entries = Object.entries(/** @type {Record<string, unknown>} */ (rawConversations));
	for (const [key, rawThread] of entries) {
		const gameId = Number(key);
		if (!Number.isInteger(gameId) || !validGameIds.has(gameId)) continue;
		if (!rawThread || typeof rawThread !== 'object') continue;

		const threadObj = /** @type {Record<string, unknown>} */ (rawThread);
		const spoilerMode =
			typeof threadObj.spoilerMode === 'string' &&
			VALID_SPOILER_MODES.includes(threadObj.spoilerMode)
				? /** @type {SpoilerMode} */ (threadObj.spoilerMode)
				: 'strict';
		const hintLevel =
			typeof threadObj.hintLevel === 'string' && VALID_HINT_LEVELS.includes(threadObj.hintLevel)
				? /** @type {HintLevel} */ (threadObj.hintLevel)
				: 'nudge';

		const rawMessages = Array.isArray(threadObj.messages) ? threadObj.messages : [];
		/** @type {ConversationMessage[]} */
		const messages = [];
		const seenMsgIds = new Set();
		for (const rawMsg of rawMessages) {
			const normalized = normalizeConversationMessage(rawMsg);
			if (normalized && !seenMsgIds.has(normalized.id)) {
				seenMsgIds.add(normalized.id);
				messages.push(normalized);
			}
		}

		result[String(gameId)] = {
			gameId,
			spoilerMode,
			hintLevel,
			messages: messages.slice(-MAX_CONVERSATION_MESSAGES)
		};
	}

	return result;
}

/**
 * Persist v3 library entries, checkpoints, and conversations to localStorage.
 * @param {LibraryEntry[]} entries
 * @param {Checkpoint[]} checkpoints
 * @param {Record<string, ConversationThread> | StorageLike | null} [conversationsOrStorage]
 * @param {StorageLike | null} [maybeStorage]
 * @param {string | null} [userId]
 * @returns {Promise<{ ok: boolean, error: string | null }>}
 */
export async function saveLibraryState(
	entries,
	checkpoints,
	conversationsOrStorage = {},
	maybeStorage = undefined,
	userId = null
) {
	// Support legacy 3-arg signature: saveLibraryState(entries, checkpoints, storage)
	let conversations = /** @type {Record<string, ConversationThread>} */ ({});
	let storage = getDefaultStorage();

	if (
		conversationsOrStorage &&
		typeof /** @type {any} */ (conversationsOrStorage).getItem === 'function'
	) {
		storage = /** @type {StorageLike} */ (conversationsOrStorage);
	} else {
		if (conversationsOrStorage && typeof conversationsOrStorage === 'object') {
			conversations = /** @type {Record<string, ConversationThread>} */ (conversationsOrStorage);
		}
		if (maybeStorage !== undefined) {
			storage = maybeStorage;
		}
	}

	if (!storage) {
		return { ok: true, error: null };
	}

	try {
		const validGameIds = new Set(entries.map((e) => e.id));
		const safeCheckpoints = dedupeCheckpoints(checkpoints, validGameIds);
		const safeConversations = dedupeConversations(conversations, validGameIds);

		const payload = JSON.stringify({
			version: LIBRARY_SCHEMA_VERSION_V3,
			items: entries,
			checkpoints: safeCheckpoints,
			conversations: safeConversations
		});
		storage.setItem(getScopedLibraryStorageKey(userId), payload);
		return { ok: true, error: null };
	} catch (err) {
		return {
			ok: false,
			error:
				err instanceof Error
					? `Unable to save library changes: ${err.message}`
					: 'Unable to save library changes to local storage.'
		};
	}
}

/**
 * Load v3 state from localStorage, migrating v2 (or v1) idempotently for guest
 * storage while keeping authenticated users strictly isolated from guest data.
 * @param {StorageLike | null} [storage]
 * @param {string | null} [userId]
 * @returns {Promise<{
 *   entries: LibraryEntry[],
 *   checkpoints: Checkpoint[],
 *   conversations: Record<string, ConversationThread>,
 *   migrated: boolean,
 *   corrupted: boolean,
 *   error: string | null
 * }>}
 */
export async function loadLibraryState(storage = getDefaultStorage(), userId = null) {
	if (!storage) {
		return {
			entries: [],
			checkpoints: [],
			conversations: {},
			migrated: false,
			corrupted: false,
			error: null
		};
	}

	const storageKey = getScopedLibraryStorageKey(userId);
	const isUserScoped = Boolean(typeof userId === 'string' && userId.trim());

	let rawV3 = null;
	try {
		rawV3 = storage.getItem(storageKey);
	} catch (err) {
		return {
			entries: [],
			checkpoints: [],
			conversations: {},
			migrated: false,
			corrupted: true,
			error:
				err instanceof Error
					? `Unable to read saved library: ${err.message}`
					: 'Unable to read saved library from local storage.'
		};
	}

	if (rawV3 !== null) {
		try {
			const parsed = JSON.parse(rawV3);
			if (
				!parsed ||
				typeof parsed !== 'object' ||
				parsed.version !== LIBRARY_SCHEMA_VERSION_V3 ||
				!Array.isArray(parsed.items) ||
				!Array.isArray(parsed.checkpoints) ||
				!parsed.conversations ||
				typeof parsed.conversations !== 'object'
			) {
				return {
					entries: [],
					checkpoints: [],
					conversations: {},
					migrated: false,
					corrupted: true,
					error:
						'Stored v3 library data is malformed. Persistence is paused to prevent data loss.'
				};
			}

			const entries = dedupeEntries(parsed.items);
			const validGameIds = new Set(entries.map((e) => e.id));
			const checkpoints = dedupeCheckpoints(parsed.checkpoints, validGameIds);
			const conversations = dedupeConversations(parsed.conversations, validGameIds);
			return { entries, checkpoints, conversations, migrated: false, corrupted: false, error: null };
		} catch {
			return {
				entries: [],
				checkpoints: [],
				conversations: {},
				migrated: false,
				corrupted: true,
				error:
					'Stored v3 library data could not be parsed. Persistence is paused to prevent data loss.'
			};
		}
	}

	// Authenticated sessions must never read legacy guest v1/v2 data during hydration
	if (isUserScoped) {
		return {
			entries: [],
			checkpoints: [],
			conversations: {},
			migrated: false,
			corrupted: false,
			error: null
		};
	}

	// Attempt idempotent migration from v2 (preserving v2 key intact as backup)
	let rawV2 = null;
	try {
		rawV2 = storage.getItem(LIBRARY_STORAGE_KEY_V2);
	} catch (err) {
		return {
			entries: [],
			checkpoints: [],
			conversations: {},
			migrated: false,
			corrupted: true,
			error:
				err instanceof Error
					? `Unable to read legacy v2 library: ${err.message}`
					: 'Unable to read legacy v2 library from local storage.'
		};
	}

	if (rawV2 !== null) {
		try {
			const parsedV2 = JSON.parse(rawV2);
			if (
				!parsedV2 ||
				typeof parsedV2 !== 'object' ||
				parsedV2.version !== LIBRARY_SCHEMA_VERSION_V2 ||
				!Array.isArray(parsedV2.items) ||
				!Array.isArray(parsedV2.checkpoints)
			) {
				return {
					entries: [],
					checkpoints: [],
					conversations: {},
					migrated: false,
					corrupted: true,
					error:
						'Legacy v2 library data has an unrecognized format and could not be migrated safely.'
				};
			}

			const entries = dedupeEntries(parsedV2.items);
			const validGameIds = new Set(entries.map((e) => e.id));
			const checkpoints = dedupeCheckpoints(parsedV2.checkpoints, validGameIds);
			/** @type {Record<string, ConversationThread>} */
			const conversations = {};
			const writeResult = await saveLibraryState(entries, checkpoints, conversations, storage);

			if (!writeResult.ok) {
				return {
					entries,
					checkpoints,
					conversations,
					migrated: false,
					corrupted: false,
					error: `Migrated in memory, but failed to persist v3 state: ${writeResult.error}`
				};
			}

			return { entries, checkpoints, conversations, migrated: true, corrupted: false, error: null };
		} catch {
			return {
				entries: [],
				checkpoints: [],
				conversations: {},
				migrated: false,
				corrupted: true,
				error:
					'Legacy v2 library data could not be parsed and could not be migrated safely.'
			};
		}
	}

	// Fallback: migrate from v1 directly to v3 (preserving v1 key intact as backup)
	let rawV1 = null;
	try {
		rawV1 = storage.getItem(LIBRARY_STORAGE_KEY_V1);
	} catch (err) {
		return {
			entries: [],
			checkpoints: [],
			conversations: {},
			migrated: false,
			corrupted: true,
			error:
				err instanceof Error
					? `Unable to read legacy library: ${err.message}`
					: 'Unable to read legacy library from local storage.'
		};
	}

	if (rawV1 === null) {
		return {
			entries: [],
			checkpoints: [],
			conversations: {},
			migrated: false,
			corrupted: false,
			error: null
		};
	}

	try {
		const parsedV1 = JSON.parse(rawV1);
		if (
			!parsedV1 ||
			typeof parsedV1 !== 'object' ||
			parsedV1.version !== LIBRARY_SCHEMA_VERSION_V1 ||
			!Array.isArray(parsedV1.items)
		) {
			return {
				entries: [],
				checkpoints: [],
				conversations: {},
				migrated: false,
				corrupted: true,
				error:
					'Legacy v1 library data has an unrecognized format and could not be migrated safely.'
			};
		}

		const entries = dedupeEntries(parsedV1.items);
		/** @type {Checkpoint[]} */
		const checkpoints = [];
		/** @type {Record<string, ConversationThread>} */
		const conversations = {};
		const writeResult = await saveLibraryState(entries, checkpoints, conversations, storage);

		if (!writeResult.ok) {
			return {
				entries,
				checkpoints,
				conversations,
				migrated: false,
				corrupted: false,
				error: `Migrated in memory, but failed to persist v3 state: ${writeResult.error}`
			};
		}

		return { entries, checkpoints, conversations, migrated: true, corrupted: false, error: null };
	} catch {
		return {
			entries: [],
			checkpoints: [],
			conversations: {},
			migrated: false,
			corrupted: true,
			error:
				'Legacy v1 library data could not be parsed and could not be migrated safely.'
		};
	}
}

/**
 * Backward-compatible wrapper returning library entries.
 * @param {StorageLike | null} [storage]
 */
export async function loadLibrary(storage = getDefaultStorage()) {
	const state = await loadLibraryState(storage);
	return { entries: state.entries, error: state.error };
}

/**
 * Backward-compatible wrapper saving library entries with empty checkpoints/conversations.
 * @param {LibraryEntry[]} entries
 * @param {StorageLike | null} [storage]
 */
export async function saveLibrary(entries, storage = getDefaultStorage()) {
	return saveLibraryState(entries, [], {}, storage);
}
