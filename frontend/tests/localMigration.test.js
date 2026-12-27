import test from 'node:test';
import assert from 'node:assert/strict';
import {
	buildMigrationPreview,
	detectLocalMigrationBundle
} from '../src/lib/migration/localMigration.js';
import {
	executeMigration,
	loadMigrationState,
	shouldPromptMigration,
	verifyImportedRecords
} from '../src/lib/migration/migrationRunner.js';
import {
	LIBRARY_STORAGE_KEY_V1,
	LIBRARY_STORAGE_KEY_V2,
	LIBRARY_STORAGE_KEY_V3
} from '../src/lib/stores/storageAdapter.js';
import { shouldSkipLibraryInit } from '../src/lib/stores/cloudCacheAdapter.js';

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

test('detectLocalMigrationBundle picks highest valid guest schema, ignores other users, and generates stable SHA-256 legacy IDs', async () => {
	const storage = createMemoryStorage({
		// Other user's scoped key MUST NEVER be read
		[`${LIBRARY_STORAGE_KEY_V3}:user:other-user`]: JSON.stringify({
			version: 3,
			items: [{ id: 999, name: 'Other User Secret Game', status: 'playing' }],
			checkpoints: [],
			conversations: {}
		}),
		// Legacy v1 backup should be ignored because v2 is higher
		[LIBRARY_STORAGE_KEY_V1]: JSON.stringify({
			version: 1,
			items: [{ id: 7331, name: 'Uncharted 4 (v1 backup)', status: 'backlog' }]
		}),
		[LIBRARY_STORAGE_KEY_V2]: JSON.stringify({
			version: 2,
			items: [
				{ id: 7331, name: 'Uncharted 4', status: 'playing', updatedAt: '2026-12-20T10:00:00.000Z' },
				{ invalid: true } // Malformed entry -> skipped safely
			],
			checkpoints: [
				{
					// Missing id -> gets deterministic cp_legacy_... ID
					gameId: 7331,
					chapter: 'Chapter 12',
					createdAt: '2026-12-20T11:00:00.000Z'
				}
			]
		}),
		cpt: 'dark'
	});

	const bundleA = await detectLocalMigrationBundle('user-a', storage);
	const bundleB = await detectLocalMigrationBundle('user-a', storage);

	assert.equal(bundleA.hasData, true);
	assert.deepEqual(bundleA.sources, ['guest-v2']);
	assert.equal(bundleA.entries.length, 1);
	assert.equal(bundleA.entries[0].name, 'Uncharted 4');
	assert.equal(bundleA.checkpoints.length, 1);
	assert.match(bundleA.checkpoints[0].id, /^cp_legacy_7331_[0-9a-f]{24}$/);
	assert.equal(bundleA.checkpoints[0].id, bundleB.checkpoints[0].id);
	assert.equal(bundleA.skippedMalformed, 1);
	assert.equal(bundleA.themePreference, 'dark');
	assert.match(bundleA.sourceFingerprint, /^[0-9a-f]{64}$/);
	assert.equal(bundleA.sourceFingerprint, bundleB.sourceFingerprint);
});

test('buildMigrationPreview defaults to preserving cloud records on conflict', async () => {
	const bundle = await detectLocalMigrationBundle(
		'user-a',
		createMemoryStorage({
			[LIBRARY_STORAGE_KEY_V3]: JSON.stringify({
				version: 3,
				items: [
					{ id: 7331, name: 'Uncharted 4', status: 'completed', updatedAt: '2026-12-25T10:00:00.000Z' },
					{ id: 113112, name: 'Hades', status: 'playing', updatedAt: '2026-12-25T10:00:00.000Z' }
				],
				checkpoints: [],
				conversations: {}
			})
		})
	);

	const cloudState = {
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
				status: /** @type {const} */ ('playing'),
				addedAt: '2026-12-24T00:00:00.000Z',
				updatedAt: '2026-12-26T00:00:00.000Z'
			}
		],
		checkpoints: [],
		conversations: {},
		preferences: null
	};

	const previewKeep = buildMigrationPreview(bundle, cloudState, 'keep_cloud');
	assert.equal(previewKeep.counts.conflictCount, 1);
	assert.equal(previewKeep.games.find((g) => g.local.id === 7331)?.action, 'conflict_keep_cloud');
	assert.equal(previewKeep.games.find((g) => g.local.id === 113112)?.action, 'import');

	const previewReplace = buildMigrationPreview(bundle, cloudState, 'replace_local');
	assert.equal(previewReplace.games.find((g) => g.local.id === 7331)?.action, 'conflict_replace_local');
});

test('executeMigration requires explicit confirmation for replace_local and blocks concurrent cloud changes', async () => {
	const bundle = await detectLocalMigrationBundle(
		'user-a',
		createMemoryStorage({
			[LIBRARY_STORAGE_KEY_V3]: JSON.stringify({
				version: 3,
				items: [{ id: 7331, name: 'Uncharted 4', status: 'completed', updatedAt: '2026-12-25T10:00:00.000Z' }],
				checkpoints: [],
				conversations: {}
			})
		})
	);
	const cloudState = {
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
				status: /** @type {const} */ ('playing'),
				addedAt: '2026-12-24T00:00:00.000Z',
				updatedAt: '2026-12-26T00:00:00.000Z'
			}
		],
		checkpoints: [],
		conversations: {},
		preferences: null
	};

	const previewReplace = buildMigrationPreview(bundle, cloudState, 'replace_local');
	const storage = createMemoryStorage();

	// Missing confirmReplace -> rejected
	const unconfirmed = await executeMigration({
		supabase: {},
		userId: 'user-a',
		bundle,
		preview: previewReplace,
		confirmReplace: false,
		storage
	});
	assert.equal(unconfirmed.ok, false);

	// Concurrent edit in cloud (updated_at changed after preview) -> must NOT overwrite
	const concurrentSupabase = {
		from() {
			return {
				select() {
					return this;
				},
				eq() {
					return this;
				},
				async maybeSingle() {
					return {
						data: { id: 'ug-1', updated_at: '2026-12-27T12:00:00.000Z' },
						error: null
					};
				}
			};
		}
	};

	const res = await executeMigration({
		supabase: concurrentSupabase,
		userId: 'user-a',
		bundle,
		preview: previewReplace,
		confirmReplace: true,
		storage,
		allowUnlockedInTest: true,
		syncCatalogFn: async () => /** @type {any} */ ({}),
		loadCloudFn: async () => /** @type {any} */ (cloudState)
	});
	assert.equal(res.ok, false);
	assert.equal(res.summary?.conflicted, 1);
});

test('executeMigration supports partial failure resume, large datasets, verification, and non-reprompt', async () => {
	const count = 60;
	const items = Array.from({ length: count }, (_, i) => ({
		id: 1000 + i,
		name: `Game ${i}`,
		status: 'playing',
		addedAt: '2026-12-20T00:00:00.000Z',
		updatedAt: '2026-12-20T00:00:00.000Z'
	}));

	const sourceStorage = createMemoryStorage({
		[LIBRARY_STORAGE_KEY_V3]: JSON.stringify({
			version: 3,
			items,
			checkpoints: [
				{
					id: 'cp_1',
					gameId: 1000,
					chapter: 'Ch 1',
					createdAt: '2026-12-20T01:00:00.000Z',
					updatedAt: '2026-12-20T01:00:00.000Z'
				}
			],
			conversations: {}
		})
	});

	const bundle = await detectLocalMigrationBundle('user-a', sourceStorage);
	const preview = buildMigrationPreview(
		bundle,
		{ entries: [], checkpoints: [], conversations: {}, preferences: null },
		'keep_cloud'
	);

	/** @type {Map<number, any>} */
	const remoteGames = new Map();
	/** @type {Map<string, any>} */
	const remoteCps = new Map();
	let failGame1010 = true;

	const mockSupabase = {
		from(table) {
			return {
				async upsert(row) {
					if (table === 'user_games') {
						remoteGames.set(row.igdb_id, {
							id: row.igdb_id,
							name: `Game ${row.igdb_id - 1000}`,
							status: row.status,
							addedAt: row.added_at,
							updatedAt: row.updated_at
						});
					} else if (table === 'checkpoints') {
						remoteCps.set(row.client_id, {
							id: row.client_id,
							gameId: row.igdb_id,
							chapter: row.chapter,
							mission: row.mission,
							location: row.location,
							note: row.note,
							createdAt: row.created_at,
							updatedAt: row.updated_at
						});
					}
					return { error: null };
				},
				select() {
					return this;
				},
				eq(_col, val) {
					this._lastVal = val;
					return this;
				},
				async maybeSingle() {
					return { data: { id: `ug-${this._lastVal}` }, error: null };
				}
			};
		}
	};

	const loadCloudFn = async () => ({
		entries: [...remoteGames.values()],
		checkpoints: [...remoteCps.values()],
		conversations: {},
		userGameIdByIgdb: new Map(),
		preferences: null
	});

	const syncCatalogFn = async (igdbId) => {
		if (igdbId === 1010 && failGame1010) {
			throw new Error('Transient IGDB failure');
		}
		return /** @type {any} */ ({ id: igdbId });
	};

	// First run: fails on game 1010
	const firstRun = await executeMigration({
		supabase: mockSupabase,
		userId: 'user-a',
		bundle,
		preview,
		storage: sourceStorage,
		allowUnlockedInTest: true,
		syncCatalogFn,
		loadCloudFn
	});
	assert.equal(firstRun.ok, false);
	assert.equal(firstRun.summary?.failed, 1);

	const midState = loadMigrationState('user-a', sourceStorage);
	assert.equal(midState.status, 'error');
	assert.equal(shouldPromptMigration(bundle, midState), true);

	// Resume after fixing transient error
	failGame1010 = false;
	const resumedRun = await executeMigration({
		supabase: mockSupabase,
		userId: 'user-a',
		bundle,
		preview,
		storage: sourceStorage,
		allowUnlockedInTest: true,
		syncCatalogFn,
		loadCloudFn
	});
	assert.equal(resumedRun.ok, true);
	assert.equal(resumedRun.status, 'completed');

	const finalState = loadMigrationState('user-a', sourceStorage);
	assert.equal(finalState.status, 'completed');
	assert.equal(shouldPromptMigration(bundle, finalState), false);

	// Original source records remain untouched
	assert.ok(sourceStorage.getItem(LIBRARY_STORAGE_KEY_V3));
});

test('executeMigration aborts immediately on account switch, enforces Web Locks fail-safe, and verifies conversations + preferences', async () => {
	const bundle = await detectLocalMigrationBundle(
		'user-a',
		createMemoryStorage({
			[LIBRARY_STORAGE_KEY_V3]: JSON.stringify({
				version: 3,
				items: [{ id: 7331, name: 'Uncharted 4', status: 'playing' }],
				checkpoints: [],
				conversations: {
					'7331': {
						gameId: 7331,
						spoilerMode: 'standard',
						hintLevel: 'guided',
						messages: [
							{
								id: 'msg_1',
								role: 'user',
								content: 'Any tips?',
								createdAt: '2026-12-20T01:00:00.000Z'
							},
							{
								id: 'msg_2',
								role: 'assistant',
								content: 'Check the ridge.',
								createdAt: '2026-12-20T01:01:00.000Z'
							}
						]
					}
				}
			}),
			cpt: 'dark'
		})
	);
	const preview = buildMigrationPreview(
		bundle,
		{ entries: [], checkpoints: [], conversations: {}, preferences: null },
		'keep_cloud'
	);

	// Without allowUnlockedInTest in Node (no Web Locks API), fails safely
	const noLock = await executeMigration({
		supabase: {},
		userId: 'user-a',
		bundle,
		preview,
		storage: createMemoryStorage()
	});
	assert.equal(noLock.ok, false);
	assert.equal(noLock.locked, true);

	const cancelled = await executeMigration({
		supabase: {},
		userId: 'user-a',
		bundle,
		preview,
		storage: createMemoryStorage(),
		allowUnlockedInTest: true,
		isCancelled: () => true
	});
	assert.equal(cancelled.ok, false);
	assert.equal(cancelled.aborted, true);

	// Verification checks status, conversations, message ordering, and user_preferences.theme
	const checkBadStatus = verifyImportedRecords(
		{
			entries: [{ id: 7331, status: 'dropped' }],
			checkpoints: [],
			conversations: {},
			preferences: { theme: 'light' }
		},
		preview,
		new Set()
	);
	assert.equal(checkBadStatus.ok, false);
	assert.match(checkBadStatus.mismatches[0], /status mismatch/);

	const checkAllGood = verifyImportedRecords(
		{
			entries: [{ id: 7331, status: 'playing' }],
			checkpoints: [],
			conversations: {
				'7331': {
					gameId: 7331,
					spoilerMode: 'standard',
					hintLevel: 'guided',
					messages: [
						{ id: 'msg_1', role: 'user', content: 'Any tips?', createdAt: '2026-12-20T01:00:00.000Z' },
						{ id: 'msg_2', role: 'assistant', content: 'Check the ridge.', createdAt: '2026-12-20T01:01:00.000Z' }
					]
				}
			},
			preferences: { theme: 'dark' }
		},
		preview,
		new Set()
	);
	assert.equal(checkAllGood.ok, true);
});

test('shouldSkipLibraryInit skips duplicate init for same user but allows forced post-migration re-hydration', () => {
	assert.equal(
		shouldSkipLibraryInit({
			initialized: true,
			force: false,
			normalizedUserId: 'user-1',
			activeUserId: 'user-1',
			hasSupabase: true,
			hadSupabase: true
		}),
		true
	);
	assert.equal(
		shouldSkipLibraryInit({
			initialized: true,
			force: true,
			normalizedUserId: 'user-1',
			activeUserId: 'user-1',
			hasSupabase: true,
			hadSupabase: true
		}),
		false
	);
	assert.equal(
		shouldSkipLibraryInit({
			initialized: true,
			force: false,
			normalizedUserId: 'user-2',
			activeUserId: 'user-1',
			hasSupabase: true,
			hadSupabase: true
		}),
		false
	);
});
