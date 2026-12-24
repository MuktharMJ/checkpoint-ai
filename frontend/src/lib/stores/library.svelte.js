import { loadLibrary, saveLibrary, VALID_STATUSES } from './storageAdapter.js';

/**
 * @typedef {import('./storageAdapter.js').GameStatus} GameStatus
 * @typedef {import('./storageAdapter.js').LibraryEntry} LibraryEntry
 */

/** @type {LibraryEntry[]} */
let entries = $state([]);
let initialized = $state(false);
let loading = $state(false);
/** @type {string | null} */
let storageError = $state(null);

const counts = $derived({
	all: entries.length,
	playing: entries.filter((e) => e.status === 'playing').length,
	completed: entries.filter((e) => e.status === 'completed').length,
	backlog: entries.filter((e) => e.status === 'backlog').length,
	dropped: entries.filter((e) => e.status === 'dropped').length
});

const continuePlaying = $derived(
	entries
		.filter((e) => e.status === 'playing')
		.toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt))
);

/**
 * Persist current entries and record any storage error.
 * @param {LibraryEntry[]} nextEntries
 */
async function commit(nextEntries) {
	entries = nextEntries;
	const result = await saveLibrary(nextEntries);
	storageError = result.ok ? null : result.error;
}

/**
 * Initialize the library store from localStorage once on the client.
 */
async function init() {
	if (initialized || loading) return;
	loading = true;
	const result = await loadLibrary();
	entries = result.entries;
	storageError = result.error;
	initialized = true;
	loading = false;
}

/**
 * Check whether an IGDB game ID is already in the library.
 * @param {number} id
 * @returns {boolean}
 */
function hasGame(id) {
	return entries.some((entry) => entry.id === id);
}

/**
 * Retrieve a library entry by IGDB ID.
 * @param {number} id
 * @returns {LibraryEntry | undefined}
 */
function getGame(id) {
	return entries.find((entry) => entry.id === id);
}

/**
 * Add an IGDB game to the library (deduplicating by IGDB ID).
 * @param {import('#lib/api.js').GameSummary & { summary?: string | null }} game
 * @param {GameStatus} [status]
 */
async function addGame(game, status = 'backlog') {
	const safeStatus = VALID_STATUSES.includes(status) ? status : 'backlog';
	const nowIso = new Date().toISOString();
	const existing = entries.find((e) => e.id === game.id);

	if (existing) {
		const updated = entries.map((e) =>
			e.id === game.id
				? {
						...e,
						name: game.name,
						slug: game.slug ?? e.slug,
						cover_url: game.cover_url ?? e.cover_url,
						cover_url_2x: game.cover_url_2x ?? e.cover_url_2x,
						release_date: game.release_date ?? e.release_date,
						release_year: game.release_year ?? e.release_year,
						genres: game.genres?.length ? game.genres : e.genres,
						platforms: game.platforms?.length ? game.platforms : e.platforms,
						summary: game.summary ?? e.summary,
						igdb_url: game.igdb_url ?? e.igdb_url,
						status: safeStatus,
						updatedAt: nowIso
					}
				: e
		);
		await commit(updated);
		return;
	}

	/** @type {LibraryEntry} */
	const newEntry = {
		id: game.id,
		name: game.name,
		slug: game.slug ?? null,
		cover_url: game.cover_url ?? null,
		cover_url_2x: game.cover_url_2x ?? null,
		release_date: game.release_date ?? null,
		release_year: game.release_year ?? null,
		genres: game.genres ?? [],
		platforms: game.platforms ?? [],
		summary: game.summary ?? null,
		igdb_url: game.igdb_url ?? null,
		status: safeStatus,
		addedAt: nowIso,
		updatedAt: nowIso
	};

	await commit([newEntry, ...entries]);
}

/**
 * Update the status of an existing library entry.
 * @param {number} id
 * @param {GameStatus} status
 */
async function updateStatus(id, status) {
	if (!VALID_STATUSES.includes(status)) return;
	const nowIso = new Date().toISOString();
	const updated = entries.map((e) =>
		e.id === id ? { ...e, status, updatedAt: nowIso } : e
	);
	await commit(updated);
}

/**
 * Remove a game from the library by IGDB ID.
 * @param {number} id
 */
async function removeGame(id) {
	const updated = entries.filter((e) => e.id !== id);
	await commit(updated);
}

function clearError() {
	storageError = null;
}

export const libraryStore = {
	get entries() {
		return entries;
	},
	get initialized() {
		return initialized;
	},
	get loading() {
		return loading;
	},
	get storageError() {
		return storageError;
	},
	get counts() {
		return counts;
	},
	get continuePlaying() {
		return continuePlaying;
	},
	init,
	hasGame,
	getGame,
	addGame,
	updateStatus,
	removeGame,
	clearError
};
