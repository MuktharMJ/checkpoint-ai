import { loadLibraryState, saveLibraryState, VALID_STATUSES } from './storageAdapter.js';
import {
	applyPendingOpsToState,
	flushPendingOps,
	loadCloudCache,
	saveCloudCache,
	shouldSkipLibraryInit
} from './cloudCacheAdapter.js';
import { loadCloudState } from '#lib/repositories/cloudRepository.js';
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
 * @typedef {'idle' | 'loading' | 'saving' | 'synced' | 'error'} SyncState
 */

/** @type {LibraryEntry[]} */
let entries = $state([]);
/** @type {Checkpoint[]} */
let checkpoints = $state([]);
/** @type {Record<string, ConversationThread>} */
let conversations = $state({});
/** @type {string | null} */
let activeUserId = $state(null);
/** @type {any} */
let activeSupabase = $state(null);
let initialized = $state(false);
let loading = $state(false);
let storageCorrupted = $state(false);
/** @type {string | null} */
let storageError = $state(null);

/** @type {SyncState} */
let syncState = $state('idle');
/** @type {string | null} */
let syncError = $state(null);
/** @type {any[]} */
let pendingOps = $state([]);
/** @type {string | null} */
let lastSyncedAt = $state(null);

let activeHydrationSeq = 0;
let isFlushing = false;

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
 * @param {string} prefix
 */
function makeOpId(prefix) {
	return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Persist current cloud snapshot and durable pending operations locally.
 */
function persistCloudSnapshotLocally() {
	if (!activeUserId) return;
	const res = saveCloudCache(activeUserId, {
		snapshot: { entries, checkpoints, conversations },
		pendingOps,
		lastSyncedAt
	});
	if (!res.ok) {
		storageError = res.error;
	}
}

/**
 * Flush durable pending writes sequentially to Supabase PostgreSQL.
 * @param {number} expectedSeq
 */
async function flushQueue(expectedSeq = activeHydrationSeq) {
	if (!activeUserId || !activeSupabase || isFlushing) return;
	if (pendingOps.length === 0) {
		syncState = 'synced';
		syncError = null;
		return;
	}

	isFlushing = true;
	const targetUserId = activeUserId;
	const targetSupabase = activeSupabase;
	syncState = 'saving';
	syncError = null;

	try {
		const result = await flushPendingOps(targetSupabase, targetUserId, pendingOps);

		// Ignore stale flush results if account switched or logged out
		if (expectedSeq !== activeHydrationSeq || activeUserId !== targetUserId) {
			return;
		}

		// Preserve any new ops enqueued while flushing was in flight
		const flushedCount = pendingOps.length - result.remainingOps.length;
		pendingOps = pendingOps.slice(flushedCount);

		if (!result.ok) {
			syncState = 'error';
			syncError = result.error;
			persistCloudSnapshotLocally();
			return;
		}

		if (pendingOps.length === 0) {
			lastSyncedAt = new Date().toISOString();
			syncState = 'synced';
			syncError = null;
		} else {
			// More ops arrived during flush; keep flushing
			isFlushing = false;
			persistCloudSnapshotLocally();
			await flushQueue(expectedSeq);
			return;
		}

		persistCloudSnapshotLocally();
	} finally {
		isFlushing = false;
	}
}

/**
 * Persist current entries, checkpoints, and conversations.
 * In cloud mode, enqueues durable pendingOps and flushes to PostgreSQL.
 * @param {LibraryEntry[]} nextEntries
 * @param {Checkpoint[]} nextCheckpoints
 * @param {Record<string, ConversationThread>} [nextConversations]
 * @param {any[]} [newOps]
 * @returns {Promise<{ ok: boolean, error: string | null }>}
 */
async function commit(
	nextEntries,
	nextCheckpoints,
	nextConversations = conversations,
	newOps = []
) {
	if (activeUserId && activeSupabase) {
		entries = nextEntries;
		checkpoints = nextCheckpoints;
		conversations = nextConversations;
		if (newOps.length > 0) {
			pendingOps = [...pendingOps, ...newOps];
		}
		persistCloudSnapshotLocally();
		await flushQueue(activeHydrationSeq);
		return { ok: true, error: null };
	}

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
 * @param {any[]} [newOps]
 * @returns {Promise<{ ok: boolean, error: string | null }>}
 */
async function commitConversations(nextConversations, newOps = []) {
	if (activeUserId && activeSupabase) {
		conversations = nextConversations;
		if (newOps.length > 0) {
			pendingOps = [...pendingOps, ...newOps];
		}
		persistCloudSnapshotLocally();
		await flushQueue(activeHydrationSeq);
		return { ok: true, error: null };
	}

	if (storageCorrupted) {
		const msg =
			'Storage is in a protected read-only state because existing data could not be parsed.';
		storageError = msg;
		return { ok: false, error: msg };
	}

	conversations = nextConversations;
	const result = await saveLibraryState(
		entries,
		checkpoints,
		nextConversations,
		undefined,
		activeUserId
	);
	if (!result.ok) {
		storageError = result.error;
		return result;
	}

	storageError = null;
	return { ok: true, error: null };
}

/**
 * Reset in-memory library, checkpoint, conversation, and sync state.
 */
function resetSessionState() {
	activeHydrationSeq += 1;
	entries = [];
	checkpoints = [];
	conversations = {};
	pendingOps = [];
	lastSyncedAt = null;
	activeUserId = null;
	activeSupabase = null;
	initialized = false;
	loading = false;
	storageCorrupted = false;
	storageError = null;
	syncState = 'idle';
	syncError = null;
	isFlushing = false;
}

/**
 * Initialize the store for an authenticated user (cloud PostgreSQL + durable cache)
 * or guest mode when `userId` / `supabaseClient` are absent.
 * @param {string | null} [userId]
 * @param {any} [supabaseClient]
 * @param {{ force?: boolean }} [options]
 */
async function init(userId = null, supabaseClient = null, options = {}) {
	const normalizedUserId =
		typeof userId === 'string' && userId.trim() ? userId.trim() : null;

	if (
		shouldSkipLibraryInit({
			initialized,
			force: Boolean(options?.force),
			normalizedUserId,
			activeUserId,
			hasSupabase: Boolean(supabaseClient),
			hadSupabase: Boolean(activeSupabase)
		})
	) {
		return;
	}

	if (normalizedUserId !== activeUserId || Boolean(supabaseClient) !== Boolean(activeSupabase)) {
		resetSessionState();
	}

	const seq = ++activeHydrationSeq;
	loading = true;
	activeUserId = normalizedUserId;
	activeSupabase = supabaseClient;

	// Cloud-authenticated mode: PostgreSQL is authoritative; durable pendingOps survive reloads
	if (normalizedUserId && supabaseClient) {
		const cached = loadCloudCache(normalizedUserId);
		entries = cached.snapshot.entries;
		checkpoints = cached.snapshot.checkpoints;
		conversations = cached.snapshot.conversations;
		pendingOps = cached.pendingOps;
		lastSyncedAt = cached.lastSyncedAt;
		syncState = 'loading';
		syncError = null;

		try {
			const cloud = await loadCloudState(supabaseClient, normalizedUserId);
			if (seq !== activeHydrationSeq || activeUserId !== normalizedUserId) {
				return;
			}

			const merged = applyPendingOpsToState(cloud, pendingOps);
			entries = merged.entries;
			checkpoints = merged.checkpoints;
			conversations = merged.conversations;
			initialized = true;
			loading = false;
			persistCloudSnapshotLocally();

			if (pendingOps.length > 0) {
				await flushQueue(seq);
			} else {
				lastSyncedAt = new Date().toISOString();
				syncState = 'synced';
				syncError = null;
				persistCloudSnapshotLocally();
			}
		} catch (err) {
			if (seq !== activeHydrationSeq || activeUserId !== normalizedUserId) {
				return;
			}
			initialized = true;
			loading = false;
			syncState = 'error';
			syncError = err instanceof Error ? err.message : 'Unable to load cloud library.';
		}
		return;
	}

	// Local-only / guest mode
	const result = await loadLibraryState(undefined, normalizedUserId);
	if (seq !== activeHydrationSeq) return;
	entries = result.entries;
	checkpoints = result.checkpoints;
	conversations = result.conversations;
	storageCorrupted = result.corrupted;
	storageError = result.error;
	initialized = true;
	loading = false;
}

async function retryPendingSync() {
	if (!activeUserId || !activeSupabase) return;
	if (!initialized) {
		await init(activeUserId, activeSupabase);
		return;
	}
	await flushQueue(activeHydrationSeq);
}

/**
 * @param {number} id
 */
function hasGame(id) {
	return entries.some((entry) => entry.id === id);
}

/**
 * @param {number} id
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
		const updatedEntry = {
			...existing,
			name: game.name,
			slug: game.slug ?? existing.slug,
			cover_url: game.cover_url ?? existing.cover_url,
			cover_url_2x: game.cover_url_2x ?? existing.cover_url_2x,
			artwork_url: game.artwork_url ?? existing.artwork_url ?? null,
			release_date: game.release_date ?? existing.release_date,
			release_year: game.release_year ?? existing.release_year,
			genres: game.genres?.length ? game.genres : existing.genres,
			platforms: game.platforms?.length ? game.platforms : existing.platforms,
			summary: game.summary ?? existing.summary,
			igdb_url: game.igdb_url ?? existing.igdb_url,
			status: safeStatus,
			updatedAt: nowIso
		};
		const updated = entries.map((e) => (e.id === game.id ? updatedEntry : e));
		await commit(updated, checkpoints, conversations, [
			{ opId: makeOpId('game'), type: 'upsert_game', entry: updatedEntry, createdAt: nowIso }
		]);
		return;
	}

	/** @type {LibraryEntry} */
	const newEntry = {
		id: game.id,
		name: game.name,
		slug: game.slug ?? null,
		cover_url: game.cover_url ?? null,
		cover_url_2x: game.cover_url_2x ?? null,
		artwork_url: game.artwork_url ?? null,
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

	await commit([newEntry, ...entries], checkpoints, conversations, [
		{ opId: makeOpId('game'), type: 'upsert_game', entry: newEntry, createdAt: nowIso }
	]);
}

/**
 * Update the status of an existing library entry.
 * @param {number} id
 * @param {GameStatus} status
 */
async function updateStatus(id, status) {
	if (!VALID_STATUSES.includes(status)) return;
	const nowIso = new Date().toISOString();
	const target = entries.find((e) => e.id === id);
	if (!target) return;

	const updatedEntry = { ...target, status, updatedAt: nowIso };
	const updated = entries.map((e) => (e.id === id ? updatedEntry : e));
	await commit(updated, checkpoints, conversations, [
		{ opId: makeOpId('game'), type: 'upsert_game', entry: updatedEntry, createdAt: nowIso }
	]);
}

/**
 * Remove a game from the library by IGDB ID.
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

	const saved = await commit(result.entries, result.checkpoints, result.conversations, [
		{ opId: makeOpId('del_game'), type: 'delete_game', igdbId: id, createdAt: new Date().toISOString() }
	]);
	return {
		ok: saved.ok,
		requiresConfirmation: false,
		checkpointCount: result.checkpointCount,
		messageCount: result.messageCount,
		error: saved.error
	};
}

/**
 * @param {number} gameId
 */
function getCheckpoints(gameId) {
	return getCheckpointsForGame(checkpoints, gameId);
}

/**
 * @param {number} gameId
 */
function getLatestCheckpoint(gameId) {
	return getLatestCheckpointForGame(checkpoints, gameId);
}

/**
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

	const saved = await commit(entries, created.checkpoints, conversations, [
		{
			opId: makeOpId('cp'),
			type: 'upsert_checkpoint',
			checkpoint: created.checkpoint,
			createdAt: new Date().toISOString()
		}
	]);
	if (!saved.ok) {
		return { ok: false, checkpoint: null, error: saved.error };
	}

	return { ok: true, checkpoint: created.checkpoint, error: null };
}

/**
 * @param {string} checkpointId
 * @param {CheckpointInput} input
 */
async function updateCheckpoint(checkpointId, input) {
	const updated = updateCheckpointRecord(checkpoints, checkpointId, input);
	if (!updated.ok) {
		return { ok: false, checkpoint: null, error: updated.error };
	}

	const saved = await commit(entries, updated.checkpoints, conversations, [
		{
			opId: makeOpId('cp'),
			type: 'upsert_checkpoint',
			checkpoint: updated.checkpoint,
			createdAt: new Date().toISOString()
		}
	]);
	if (!saved.ok) {
		return { ok: false, checkpoint: null, error: saved.error };
	}

	return { ok: true, checkpoint: updated.checkpoint, error: null };
}

/**
 * @param {string} checkpointId
 */
async function deleteCheckpoint(checkpointId) {
	const existing = checkpoints.find((c) => c.id === checkpointId);
	const deleted = deleteCheckpointRecord(checkpoints, checkpointId);
	if (!deleted.ok || !existing) {
		return { ok: false, error: 'Checkpoint not found.' };
	}

	const saved = await commit(entries, deleted.checkpoints, conversations, [
		{
			opId: makeOpId('del_cp'),
			type: 'delete_checkpoint',
			checkpointId,
			gameId: existing.gameId,
			createdAt: new Date().toISOString()
		}
	]);
	return { ok: saved.ok, error: saved.error };
}

function clearError() {
	storageError = null;
	syncError = null;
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
	get syncState() {
		return syncState;
	},
	get syncError() {
		return syncError;
	},
	get pendingCount() {
		return pendingOps.length;
	},
	get counts() {
		return counts;
	},
	get continuePlaying() {
		return continuePlaying;
	},
	init,
	resetSessionState,
	retryPendingSync,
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
