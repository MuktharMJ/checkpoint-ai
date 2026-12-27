import test from 'node:test';
import assert from 'node:assert/strict';
import { authorizedFetch, setAuthTokenProvider } from '../src/lib/api.js';
import { fetchAllPaginated, loadCloudState } from '../src/lib/repositories/cloudRepository.js';
import {
	applyPendingOpsToState,
	flushPendingOps,
	getCloudCacheStorageKey,
	loadCloudCache,
	saveCloudCache
} from '../src/lib/stores/cloudCacheAdapter.js';
import {
	LIBRARY_STORAGE_KEY_V3,
	loadLibraryState
} from '../src/lib/stores/storageAdapter.js';

function createMemoryStorage(initial = {}) {
	const map = new Map(Object.entries(initial));
	return {
		getItem(key) {
			return map.has(key) ? map.get(key) : null;
		},
		setItem(key, value) {
			map.set(key, String(value));
		}
	};
}

test('authorizedFetch attaches Bearer token and retries once on 401 without looping', async () => {
	let refreshCalls = 0;
	let fetchCalls = 0;

	setAuthTokenProvider({
		getAccessToken: async () => 'expired-token',
		refreshAccessToken: async () => {
			refreshCalls += 1;
			return 'fresh-token';
		}
	});

	const mockFetch = async (_url, init) => {
		fetchCalls += 1;
		const auth = init.headers.get('Authorization');
		if (auth === 'Bearer fresh-token') {
			return new Response(JSON.stringify({ ok: true }), { status: 200 });
		}
		return new Response(JSON.stringify({ detail: 'Unauthorized' }), { status: 401 });
	};

	const res = await authorizedFetch('http://localhost:8000/api/companion/status', {}, mockFetch);
	assert.equal(res.status, 200);
	assert.equal(refreshCalls, 1);
	assert.equal(fetchCalls, 2);

	// If refreshed token still returns 401, do NOT loop
	fetchCalls = 0;
	refreshCalls = 0;
	const always401 = async () => {
		fetchCalls += 1;
		return new Response(null, { status: 401 });
	};
	const failed = await authorizedFetch('http://localhost:8000/api/companion/status', {}, always401);
	assert.equal(failed.status, 401);
	assert.equal(refreshCalls, 1);
	assert.equal(fetchCalls, 2);

	setAuthTokenProvider({ getAccessToken: async () => null });
});

test('fetchAllPaginated loads large datasets across multiple pages without truncation', async () => {
	const totalRows = 1250;
	const dataset = Array.from({ length: totalRows }, (_, i) => ({ id: i + 1 }));

	const rows = await fetchAllPaginated(async (from, to) => ({
		data: dataset.slice(from, to + 1),
		error: null
	}));

	assert.equal(rows.length, totalRows);
	assert.equal(rows[0].id, 1);
	assert.equal(rows[totalRows - 1].id, totalRows);
});

test('cloudCacheAdapter preserves guest/pre-existing local records and replays durable pendingOps on reload', async () => {
	const guestPayload = JSON.stringify({
		version: 3,
		items: [{ id: 10, name: 'Guest Title', status: 'playing' }],
		checkpoints: [],
		conversations: {}
	});
	const preExistingUserLocal = JSON.stringify({
		version: 3,
		items: [{ id: 20, name: 'Phase 2 Local Title', status: 'backlog' }],
		checkpoints: [],
		conversations: {}
	});

	const storage = createMemoryStorage({
		[LIBRARY_STORAGE_KEY_V3]: guestPayload,
		[`${LIBRARY_STORAGE_KEY_V3}:user:user-a`]: preExistingUserLocal
	});

	const pendingOps = [
		{
			opId: 'cp_1',
			type: 'upsert_checkpoint',
			checkpoint: {
				id: 'cp_local_1',
				gameId: 7331,
				chapter: 'Chapter 12',
				mission: null,
				location: "King's Bay",
				note: 'Pending offline note',
				createdAt: '2026-12-27T10:00:00.000Z',
				updatedAt: '2026-12-27T10:00:00.000Z'
			},
			createdAt: '2026-12-27T10:00:00.000Z'
		}
	];

	saveCloudCache(
		'user-a',
		{
			snapshot: { entries: [], checkpoints: [], conversations: {} },
			pendingOps,
			lastSyncedAt: null
		},
		storage
	);

	// Reload simulation: pendingOps survive and replay over authoritative cloud state
	const reloadedCache = loadCloudCache('user-a', storage);
	assert.equal(reloadedCache.pendingOps.length, 1);

	const merged = applyPendingOpsToState(
		{
			entries: [
				{
					id: 7331,
					name: 'Uncharted 4',
					slug: null,
					cover_url: null,
					cover_url_2x: null,
					release_date: null,
					release_year: 2016,
					genres: [],
					platforms: [],
					summary: null,
					igdb_url: null,
					status: 'playing',
					addedAt: '2026-12-27T09:00:00.000Z',
					updatedAt: '2026-12-27T09:00:00.000Z'
				}
			],
			checkpoints: [],
			conversations: {}
		},
		reloadedCache.pendingOps
	);

	assert.equal(merged.checkpoints.length, 1);
	assert.equal(merged.checkpoints[0].id, 'cp_local_1');

	// Verify guest and Phase 2 localStorage records were NEVER overwritten
	const guestAfter = await loadLibraryState(storage, null);
	assert.equal(guestAfter.entries[0].name, 'Guest Title');
	const phase2After = await loadLibraryState(storage, 'user-a');
	assert.equal(phase2After.entries[0].name, 'Phase 2 Local Title');
	assert.equal(getCloudCacheStorageKey('user-a'), 'checkpoint_ai_cloud_cache_v1:user:user-a');
});

test('flushPendingOps stops on first failure and completes remaining ops on explicit retry', async () => {
	let failSecond = true;
	const ops = [
		{ opId: '1', type: 'delete_checkpoint', checkpointId: 'cp_1', gameId: 7331 },
		{ opId: '2', type: 'delete_checkpoint', checkpointId: 'cp_2', gameId: 7331 }
	];

	const repo = {
		async deleteCheckpoint(_sb, _uid, cpId) {
			if (cpId === 'cp_2' && failSecond) {
				throw new Error('Network timeout');
			}
		}
	};

	const firstAttempt = await flushPendingOps({}, 'user-a', ops, repo);
	assert.equal(firstAttempt.ok, false);
	assert.equal(firstAttempt.remainingOps.length, 1);
	assert.equal(firstAttempt.remainingOps[0].checkpointId, 'cp_2');

	failSecond = false;
	const retryAttempt = await flushPendingOps({}, 'user-a', firstAttempt.remainingOps, repo);
	assert.equal(retryAttempt.ok, true);
	assert.equal(retryAttempt.remainingOps.length, 0);
});

test('loadCloudState maps joined Supabase rows cleanly', async () => {
	const mockSupabase = {
		from(table) {
			const chain = {
				select() {
					return chain;
				},
				eq() {
					return chain;
				},
				order() {
					return chain;
				},
				async range() {
					if (table === 'user_games') {
						return {
							data: [
								{
									id: 'ug-1',
									user_id: 'user-a',
									igdb_id: 7331,
									status: 'playing',
									added_at: '2026-12-27T00:00:00.000Z',
									updated_at: '2026-12-27T01:00:00.000Z',
									games: {
										igdb_id: 7331,
										name: 'Uncharted 4',
										slug: 'uncharted-4',
										cover_url: null,
										cover_url_2x: null,
										release_date: '2016-05-10',
										release_year: 2016,
										genres: ['Adventure'],
										platforms: [{ name: 'PS4', abbreviation: 'PS4' }],
										summary: null,
										igdb_url: null
									}
								}
							],
							error: null
						};
					}
					if (table === 'checkpoints') {
						return {
							data: [
								{
									id: 'cp-uuid-1',
									user_id: 'user-a',
									user_game_id: 'ug-1',
									igdb_id: 7331,
									client_id: 'cp_client_1',
									chapter: 'Chapter 12',
									mission: null,
									location: "King's Bay",
									note: 'Saved before tower',
									created_at: '2026-12-27T02:00:00.000Z',
									updated_at: '2026-12-27T02:00:00.000Z'
								}
							],
							error: null
						};
					}
					if (table === 'conversations') {
						return {
							data: [
								{
									id: 'conv-uuid-1',
									user_id: 'user-a',
									user_game_id: 'ug-1',
									igdb_id: 7331,
									spoiler_mode: 'strict',
									hint_level: 'nudge'
								}
							],
							error: null
						};
					}
					if (table === 'conversation_messages') {
						return {
							data: [
								{
									id: 'msg-uuid-1',
									conversation_id: 'conv-uuid-1',
									user_id: 'user-a',
									client_id: 'msg_client_1',
									role: 'user',
									content: 'Recap so far?',
									model: null,
									incomplete: false,
									spoiler_flagged: false,
									checkpoint_snapshot: null,
									created_at: '2026-12-27T03:00:00.000Z'
								}
							],
							error: null
						};
					}
					return { data: [], error: null };
				},
				async maybeSingle() {
					return { data: { theme: 'dark', default_spoiler_mode: 'strict', default_hint_level: 'nudge' }, error: null };
				}
			};
			return chain;
		}
	};

	const loaded = await loadCloudState(mockSupabase, 'user-a');
	assert.equal(loaded.entries.length, 1);
	assert.equal(loaded.entries[0].name, 'Uncharted 4');
	assert.equal(loaded.checkpoints[0].id, 'cp_client_1');
	assert.equal(loaded.conversations['7331'].messages[0].id, 'msg_client_1');
	assert.equal(loaded.preferences?.theme, 'dark');
});

test('applyPendingOpsToState deduplicates repeated message/checkpoint ops and handles storage write failures', () => {
	const msg = {
		id: 'msg_dup_1',
		role: /** @type {const} */ ('user'),
		content: 'Duplicate check',
		createdAt: '2026-12-27T04:00:00.000Z',
		model: null,
		incomplete: false,
		spoilerFlagged: false,
		checkpointSnapshot: null
	};
	const merged = applyPendingOpsToState(
		{ entries: [], checkpoints: [], conversations: {} },
		[
			{ opId: '1', type: 'append_message', igdbId: 7331, spoilerMode: 'strict', hintLevel: 'nudge', message: msg },
			{ opId: '2', type: 'append_message', igdbId: 7331, spoilerMode: 'strict', hintLevel: 'nudge', message: msg }
		]
	);
	assert.equal(merged.conversations['7331'].messages.length, 1);

	const failingStorage = {
		getItem() {
			return null;
		},
		setItem() {
			throw new Error('QuotaExceededError');
		}
	};
	const writeRes = saveCloudCache(
		'user-a',
		{ snapshot: { entries: [], checkpoints: [], conversations: {} }, pendingOps: [], lastSyncedAt: null },
		failingStorage
	);
	assert.equal(writeRes.ok, false);
	assert.match(writeRes.error ?? '', /QuotaExceededError/);
});

test('flushPendingOps surfaces delete-versus-update conflict when parent game was deleted remotely', async () => {
	const ops = [
		{
			opId: 'cp_orphan',
			type: 'upsert_checkpoint',
			checkpoint: {
				id: 'cp_1',
				gameId: 7331,
				chapter: 'Chapter 5',
				mission: null,
				location: null,
				note: null,
				createdAt: '2026-12-27T05:00:00.000Z',
				updatedAt: '2026-12-27T05:00:00.000Z'
			}
		}
	];
	const repo = {
		async upsertCheckpoint() {
			throw new Error('Library entry no longer exists in cloud.');
		}
	};
	const res = await flushPendingOps({}, 'user-a', ops, repo);
	assert.equal(res.ok, false);
	assert.match(res.error ?? '', /no longer exists in cloud/);
	assert.equal(res.remainingOps.length, 1);
});
