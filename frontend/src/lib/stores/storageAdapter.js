/**
 * Versioned, async-compatible persistence adapter for the personal game library
 * and checkpoint history. Backed by localStorage in Sprint 04–05; designed to
 * swap to Supabase in a later sprint.
 */

export const LIBRARY_STORAGE_KEY_V1 = 'checkpoint_ai_library_v1';
export const LIBRARY_STORAGE_KEY_V2 = 'checkpoint_ai_library_v2';
export const LIBRARY_SCHEMA_VERSION_V1 = 1;
export const LIBRARY_SCHEMA_VERSION_V2 = 2;

export const VALID_STATUSES = ['playing', 'completed', 'backlog', 'dropped'];

export const CHECKPOINT_LIMITS = {
	chapter: 120,
	mission: 160,
	location: 160,
	note: 1500
};

/**
 * @typedef {'playing' | 'completed' | 'backlog' | 'dropped'} GameStatus
 */

/**
 * @typedef {Object} LibraryEntry
 * @property {number} id
 * @property {string} name
 * @property {string | null} slug
 * @property {string | null} cover_url
 * @property {string | null} cover_url_2x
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
		if (
			normalized &&
			validGameIds.has(normalized.gameId) &&
			!seenIds.has(normalized.id)
		) {
			seenIds.add(normalized.id);
			deduped.push(normalized);
		}
	}
	return deduped;
}

/**
 * Persist v2 library entries and checkpoints to localStorage.
 * @param {LibraryEntry[]} entries
 * @param {Checkpoint[]} checkpoints
 * @param {StorageLike | null} [storage]
 * @returns {Promise<{ ok: boolean, error: string | null }>}
 */
export async function saveLibraryState(entries, checkpoints, storage = getDefaultStorage()) {
	if (!storage) {
		return { ok: true, error: null };
	}

	try {
		const validGameIds = new Set(entries.map((e) => e.id));
		const safeCheckpoints = dedupeCheckpoints(checkpoints, validGameIds);

		const payload = JSON.stringify({
			version: LIBRARY_SCHEMA_VERSION_V2,
			items: entries,
			checkpoints: safeCheckpoints
		});
		storage.setItem(LIBRARY_STORAGE_KEY_V2, payload);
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
 * Load v2 state from localStorage, migrating v1 data idempotently while
 * preserving the original v1 payload as a backup. Never overwrites corrupted data.
 * @param {StorageLike | null} [storage]
 * @returns {Promise<{
 *   entries: LibraryEntry[],
 *   checkpoints: Checkpoint[],
 *   migrated: boolean,
 *   corrupted: boolean,
 *   error: string | null
 * }>}
 */
export async function loadLibraryState(storage = getDefaultStorage()) {
	if (!storage) {
		return { entries: [], checkpoints: [], migrated: false, corrupted: false, error: null };
	}

	let rawV2 = null;
	try {
		rawV2 = storage.getItem(LIBRARY_STORAGE_KEY_V2);
	} catch (err) {
		return {
			entries: [],
			checkpoints: [],
			migrated: false,
			corrupted: true,
			error:
				err instanceof Error
					? `Unable to read saved library: ${err.message}`
					: 'Unable to read saved library from local storage.'
		};
	}

	if (rawV2 !== null) {
		try {
			const parsed = JSON.parse(rawV2);
			if (
				!parsed ||
				typeof parsed !== 'object' ||
				parsed.version !== LIBRARY_SCHEMA_VERSION_V2 ||
				!Array.isArray(parsed.items) ||
				!Array.isArray(parsed.checkpoints)
			) {
				return {
					entries: [],
					checkpoints: [],
					migrated: false,
					corrupted: true,
					error:
						'Stored v2 library data is malformed. Persistence is paused to prevent data loss.'
				};
			}

			const entries = dedupeEntries(parsed.items);
			const validGameIds = new Set(entries.map((e) => e.id));
			const checkpoints = dedupeCheckpoints(parsed.checkpoints, validGameIds);
			return { entries, checkpoints, migrated: false, corrupted: false, error: null };
		} catch {
			return {
				entries: [],
				checkpoints: [],
				migrated: false,
				corrupted: true,
				error:
					'Stored v2 library data could not be parsed. Persistence is paused to prevent data loss.'
			};
		}
	}

	// Attempt idempotent migration from v1 (preserving v1 key intact as backup)
	let rawV1 = null;
	try {
		rawV1 = storage.getItem(LIBRARY_STORAGE_KEY_V1);
	} catch (err) {
		return {
			entries: [],
			checkpoints: [],
			migrated: false,
			corrupted: true,
			error:
				err instanceof Error
					? `Unable to read legacy library: ${err.message}`
					: 'Unable to read legacy library from local storage.'
		};
	}

	if (rawV1 === null) {
		return { entries: [], checkpoints: [], migrated: false, corrupted: false, error: null };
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
				migrated: false,
				corrupted: true,
				error:
					'Legacy v1 library data has an unrecognized format and could not be migrated safely.'
			};
		}

		const entries = dedupeEntries(parsedV1.items);
		/** @type {Checkpoint[]} */
		const checkpoints = [];
		const writeResult = await saveLibraryState(entries, checkpoints, storage);

		if (!writeResult.ok) {
			return {
				entries,
				checkpoints,
				migrated: false,
				corrupted: false,
				error: `Migrated in memory, but failed to persist v2 state: ${writeResult.error}`
			};
		}

		return { entries, checkpoints, migrated: true, corrupted: false, error: null };
	} catch {
		return {
			entries: [],
			checkpoints: [],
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
 * Backward-compatible wrapper saving library entries with empty checkpoints.
 * @param {LibraryEntry[]} entries
 * @param {StorageLike | null} [storage]
 */
export async function saveLibrary(entries, storage = getDefaultStorage()) {
	return saveLibraryState(entries, [], storage);
}
