import { loadLibraryState, saveLibraryState, VALID_STATUSES } from './storageAdapter.js';
import {
	createCheckpointRecord,
	deleteCheckpointRecord,
	getCheckpointsForGame,
	getLatestCheckpointForGame,
	removeGameCascade,
	updateCheckpointRecord
} from './checkpointContext.js';

/**
 * @typedef {import('./storageAdapter.js').GameStatus} GameStatus
 * @typedef {import('./storageAdapter.js').LibraryEntry} LibraryEntry
 * @typedef {import('./storageAdapter.js').Checkpoint} Checkpoint
 * @typedef {import('./storageAdapter.js').ConversationThread} ConversationThread
 * @typedef {import('./checkpointContext.js').CheckpointInput} CheckpointInput
 */

/** @type {LibraryEntry[]} */
let entries = $state([]);
/** @type {Checkpoint[]} */
let checkpoints = $state([]);
/** @type {Record<string, ConversationThread>} */
let conversations = $state({});
/** @type {string | null} */
let activeUserId = $state(null);
let initialized = $state(false);
let loading = $state(false);
let storageCorrupted = $state(false);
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
 * Persist current entries, checkpoints, and conversations unless storage is corrupted.
 * @param {LibraryEntry[]} nextEntries
 * @param {Checkpoint[]} nextCheckpoints
 * @param {Record<string, ConversationThread>} [nextConversations]
 * @returns {Promise<{ ok: boolean, error: string | null }>}
 */
async function commit(nextEntries, nextCheckpoints, nextConversations = conversations) {
	if (storageCorrupted) {
		const msg =
			'Storage is in a protected read-only state because existing data could not be parsed.';
		storageError = msg;
		return { ok: false, error: msg };
	}

	const result = await saveLibraryState(
		nextEntries,
		nextCheckpoints,
		nextConversations,
		undefined,
		activeUserId
	);
	if (!result.ok) {
		storageError = result.error;
		return result;
	}

	entries = nextEntries;
	checkpoints = nextCheckpoints;
	conversations = nextConversations;
	storageError = null;
	return { ok: true, error: null };
}

/**
 * Commit conversation updates without silently discarding in-memory messages on write failure.
 * @param {Record<string, ConversationThread>} nextConversations
 * @returns {Promise<{ ok: boolean, error: string | null }>}
 */
async function commitConversations(nextConversations) {
	if (storageCorrupted) {
		const msg =
			'Storage is in a protected read-only state because existing data could not be parsed.';
		storageError = msg;
		return { ok: false, error: msg };
	}

	conversations = nextConversations;
	const result = await saveLibraryState(entries, checkpoints, nextConversations, undefined, activeUserId);
	if (!result.ok) {
		storageError = result.error;
		return result;
	}

	storageError = null;
	return { ok: true, error: null };
}

/**
 * Reset in-memory library, checkpoint, and conversation state (used on logout or account switch).
 */
function resetSessionState() {
	entries = [];
	checkpoints = [];
	conversations = {};
	activeUserId = null;
	initialized = false;
	storageCorrupted = false;
	storageError = null;
}

/**
 * Initialize the library, checkpoint, and conversation store for a specific authenticated user
 * (or guest when null), resetting in-memory state if the account changed.
 * @param {string | null} [userId]
 */
async function init(userId = null) {
	const normalizedUserId =
		typeof userId === 'string' && userId.trim() ? userId.trim() : null;

	if (initialized && normalizedUserId === activeUserId) return;
	if (loading) return;

	if (normalizedUserId !== activeUserId) {
		resetSessionState();
	}

	loading = true;
	activeUserId = normalizedUserId;
	const result = await loadLibraryState(undefined, normalizedUserId);
	entries = result.entries;
	checkpoints = result.checkpoints;
	conversations = result.conversations;
	storageCorrupted = result.corrupted;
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
		await commit(updated, checkpoints);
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

	await commit([newEntry, ...entries], checkpoints);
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
	await commit(updated, checkpoints);
}

/**
 * Remove a game from the library by IGDB ID.
 * Requires `confirmCascade: true` if the game has associated checkpoints.
 * @param {number} id
 * @param {{ confirmCascade?: boolean }} [options]
 */
async function removeGame(id, options = {}) {
	const result = removeGameCascade(entries, checkpoints, conversations, id, options);
	if (!result.ok) {
		return {
			ok: false,
			requiresConfirmation: result.requiresConfirmation,
			checkpointCount: result.checkpointCount,
			messageCount: result.messageCount,
			error: null
		};
	}

	const saved = await commit(result.entries, result.checkpoints, result.conversations);
	return {
		ok: saved.ok,
		requiresConfirmation: false,
		checkpointCount: result.checkpointCount,
		messageCount: result.messageCount,
		error: saved.error
	};
}

/**
 * Return checkpoints for a game ordered chronologically (newest createdAt first).
 * @param {number} gameId
 * @returns {Checkpoint[]}
 */
function getCheckpoints(gameId) {
	return getCheckpointsForGame(checkpoints, gameId);
}

/**
 * Return the latest checkpoint for a game based on createdAt.
 * @param {number} gameId
 * @returns {Checkpoint | null}
 */
function getLatestCheckpoint(gameId) {
	return getLatestCheckpointForGame(checkpoints, gameId);
}

/**
 * Add a checkpoint for a game in the library without mutating game status.
 * @param {number} gameId
 * @param {CheckpointInput} input
 */
async function addCheckpoint(gameId, input) {
	if (!hasGame(gameId)) {
		return { ok: false, checkpoint: null, error: 'Game must be in your library first.' };
	}

	const created = createCheckpointRecord(checkpoints, gameId, input);
	if (!created.ok) {
		return { ok: false, checkpoint: null, error: created.error };
	}

	const saved = await commit(entries, created.checkpoints);
	if (!saved.ok) {
		return { ok: false, checkpoint: null, error: saved.error };
	}

	return { ok: true, checkpoint: created.checkpoint, error: null };
}

/**
 * Edit an existing checkpoint while preserving its original createdAt.
 * @param {string} checkpointId
 * @param {CheckpointInput} input
 */
async function updateCheckpoint(checkpointId, input) {
	const updated = updateCheckpointRecord(checkpoints, checkpointId, input);
	if (!updated.ok) {
		return { ok: false, checkpoint: null, error: updated.error };
	}

	const saved = await commit(entries, updated.checkpoints);
	if (!saved.ok) {
		return { ok: false, checkpoint: null, error: saved.error };
	}

	return { ok: true, checkpoint: updated.checkpoint, error: null };
}

/**
 * Delete a checkpoint by ID.
 * @param {string} checkpointId
 */
async function deleteCheckpoint(checkpointId) {
	const deleted = deleteCheckpointRecord(checkpoints, checkpointId);
	if (!deleted.ok) {
		return { ok: false, error: 'Checkpoint not found.' };
	}

	const saved = await commit(entries, deleted.checkpoints);
	return { ok: saved.ok, error: saved.error };
}

function clearError() {
	storageError = null;
}

export const libraryStore = {
	get entries() {
		return entries;
	},
	get checkpoints() {
		return checkpoints;
	},
	get conversations() {
		return conversations;
	},
	get initialized() {
		return initialized;
	},
	get loading() {
		return loading;
	},
	get storageCorrupted() {
		return storageCorrupted;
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
	resetSessionState,
	hasGame,
	getGame,
	addGame,
	updateStatus,
	removeGame,
	getCheckpoints,
	getLatestCheckpoint,
	addCheckpoint,
	updateCheckpoint,
	deleteCheckpoint,
	commitConversations,
	clearError
};
