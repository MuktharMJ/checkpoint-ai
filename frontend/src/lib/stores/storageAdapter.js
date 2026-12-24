/**
 * Versioned, async-compatible persistence adapter for the personal game library.
 * Backed by localStorage in Sprint 04; designed to swap to Supabase in a later sprint.
 */

export const LIBRARY_STORAGE_KEY = 'checkpoint_ai_library_v1';
export const LIBRARY_SCHEMA_VERSION = 1;

export const VALID_STATUSES = ['playing', 'completed', 'backlog', 'dropped'];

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
 * Validate and normalize a raw stored entry.
 * @param {unknown} raw
 * @returns {LibraryEntry | null}
 */
function normalizeEntry(raw) {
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
 * Load library entries from localStorage.
 * @returns {Promise<{ entries: LibraryEntry[], error: string | null }>}
 */
export async function loadLibrary() {
	if (typeof window === 'undefined') {
		return { entries: [], error: null };
	}

	try {
		const raw = window.localStorage.getItem(LIBRARY_STORAGE_KEY);
		if (!raw) {
			return { entries: [], error: null };
		}

		const parsed = JSON.parse(raw);
		if (
			!parsed ||
			typeof parsed !== 'object' ||
			parsed.version !== LIBRARY_SCHEMA_VERSION ||
			!Array.isArray(parsed.items)
		) {
			return {
				entries: [],
				error: 'Stored library data had an unrecognized format and could not be loaded.'
			};
		}

		/** @type {LibraryEntry[]} */
		const deduped = [];
		const seen = new Set();
		for (const rawItem of parsed.items) {
			const normalized = normalizeEntry(rawItem);
			if (normalized && !seen.has(normalized.id)) {
				seen.add(normalized.id);
				deduped.push(normalized);
			}
		}

		return { entries: deduped, error: null };
	} catch (err) {
		return {
			entries: [],
			error:
				err instanceof Error
					? `Unable to read saved library: ${err.message}`
					: 'Unable to read saved library from local storage.'
		};
	}
}

/**
 * Persist library entries to localStorage.
 * @param {LibraryEntry[]} entries
 * @returns {Promise<{ ok: boolean, error: string | null }>}
 */
export async function saveLibrary(entries) {
	if (typeof window === 'undefined') {
		return { ok: true, error: null };
	}

	try {
		const payload = JSON.stringify({
			version: LIBRARY_SCHEMA_VERSION,
			items: entries
		});
		window.localStorage.setItem(LIBRARY_STORAGE_KEY, payload);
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
