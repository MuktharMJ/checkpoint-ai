import test from 'node:test';
import assert from 'node:assert/strict';
import {
	formatAccountDisplay,
	mapAuthErrorCode,
	sanitizeRedirectPath
} from '../src/lib/auth/redirects.js';
import {
	createRecoveryToken,
	extractSessionIdFromJwt,
	hasRecoveryAmrClaim,
	verifyRecoveryToken
} from '../src/lib/auth/recoveryToken.js';
import {
	getScopedLibraryStorageKey,
	LIBRARY_STORAGE_KEY_V1,
	LIBRARY_STORAGE_KEY_V3,
	loadLibraryState,
	saveLibraryState
} from '../src/lib/stores/storageAdapter.js';

function createMemoryStorage(initial = {}) {
	const map = new Map(Object.entries(initial));
	return {
		getItem(key) {
			return map.has(key) ? map.get(key) : null;
		},
		setItem(key, value) {
			map.set(key, String(value));
		},
		dump() {
			return Object.fromEntries(map.entries());
		}
	};
}

test('sanitizeRedirectPath allows safe internal routes and blocks open-redirect vectors', () => {
	const origin = 'http://localhost:5173';

	assert.equal(sanitizeRedirectPath('/dashboard', { origin }), '/dashboard');
	assert.equal(
		sanitizeRedirectPath('/companion?gameId=7331#latest', { origin }),
		'/companion?gameId=7331#latest'
	);

	// Protocol-relative, external, backslash, encoded slashes, control chars
	assert.equal(sanitizeRedirectPath('//evil.com/phish', { origin }), '/dashboard');
	assert.equal(sanitizeRedirectPath('https://evil.com/dashboard', { origin }), '/dashboard');
	assert.equal(sanitizeRedirectPath('/\\evil.com', { origin }), '/dashboard');
	assert.equal(sanitizeRedirectPath('/%2f/evil.com', { origin }), '/dashboard');
	assert.equal(sanitizeRedirectPath('/%5cevil.com', { origin }), '/dashboard');
	assert.equal(sanitizeRedirectPath('/dashboard\r\nSet-Cookie: a=1', { origin }), '/dashboard');
	assert.equal(sanitizeRedirectPath('/dashboard%0d%0a', { origin }), '/dashboard');

	// Auth-loop routes blocked
	assert.equal(sanitizeRedirectPath('/login', { origin }), '/dashboard');
	assert.equal(sanitizeRedirectPath('/register', { origin }), '/dashboard');
	assert.equal(sanitizeRedirectPath('/forgot-password', { origin }), '/dashboard');
	assert.equal(sanitizeRedirectPath('/auth/callback?code=123', { origin }), '/dashboard');
	assert.equal(sanitizeRedirectPath('/logout', { origin }), '/dashboard');
	assert.equal(sanitizeRedirectPath('/reset-password', { origin }), '/dashboard');
	assert.equal(
		sanitizeRedirectPath('/reset-password', { origin, allowResetPassword: true }),
		'/reset-password'
	);
});

test('mapAuthErrorCode maps known callback/auth errors safely', () => {
	assert.ok(mapAuthErrorCode('oauth_failed')?.includes('Google sign-in'));
	assert.ok(mapAuthErrorCode('invalid_callback')?.includes('expired'));
	assert.ok(mapAuthErrorCode('recovery_required')?.includes('password reset'));
	assert.equal(mapAuthErrorCode('unknown_code'), null);
	assert.equal(mapAuthErrorCode(null), null);
});

test('formatAccountDisplay handles missing profile metadata and sanitizes avatar URLs', () => {
	assert.deepEqual(
		formatAccountDisplay({
			email: 'player@example.com',
			displayName: 'Alex Mercer',
			avatarUrl: 'https://lh3.googleusercontent.com/a/avatar'
		}),
		{
			name: 'Alex Mercer',
			email: 'player@example.com',
			avatarUrl: 'https://lh3.googleusercontent.com/a/avatar',
			initials: 'AM'
		}
	);

	// Missing displayName falls back to email prefix; unsafe avatar URL rejected
	assert.deepEqual(
		formatAccountDisplay({
			email: 'solo@example.com',
			displayName: null,
			avatarUrl: 'javascript:alert(1)'
		}),
		{
			name: 'solo',
			email: 'solo@example.com',
			avatarUrl: null,
			initials: 'SO'
		}
	);

	assert.deepEqual(formatAccountDisplay(null), {
		name: 'Player',
		email: null,
		avatarUrl: null,
		initials: 'PL'
	});
});

test('localStorage adapter strictly isolates authenticated accounts from guest and other users', async () => {
	const guestPayload = JSON.stringify({
		version: 3,
		items: [{ id: 10, name: 'Guest Game', status: 'playing' }],
		checkpoints: [],
		conversations: {}
	});
	const legacyV1 = JSON.stringify({
		version: 1,
		items: [{ id: 11, name: 'Legacy V1 Game', status: 'backlog' }]
	});

	const storage = createMemoryStorage({
		[LIBRARY_STORAGE_KEY_V3]: guestPayload,
		[LIBRARY_STORAGE_KEY_V1]: legacyV1
	});

	// Authenticated User A must NOT see guest v3 or legacy v1 data
	const userAState = await loadLibraryState(storage, 'user-a');
	assert.equal(userAState.entries.length, 0);
	assert.equal(userAState.corrupted, false);

	// Save User A's own game
	await saveLibraryState(
		[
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
				addedAt: '2026-12-27T00:00:00.000Z',
				updatedAt: '2026-12-27T00:00:00.000Z'
			}
		],
		[],
		{},
		storage,
		'user-a'
	);

	// Authenticated User B must NOT see User A's game or guest data
	const userBState = await loadLibraryState(storage, 'user-b');
	assert.equal(userBState.entries.length, 0);

	// Guest data remains 100% preserved
	const guestState = await loadLibraryState(storage, null);
	assert.equal(guestState.entries.length, 1);
	assert.equal(guestState.entries[0].name, 'Guest Game');

	assert.equal(getScopedLibraryStorageKey('user-a'), `${LIBRARY_STORAGE_KEY_V3}:user:user-a`);
	assert.equal(getScopedLibraryStorageKey(null), LIBRARY_STORAGE_KEY_V3);
});

test('recoveryToken binds strictly to user ID + session ID, enforces expiry, and rejects tampering', async () => {
	const now = 1_700_000_000_000;
	const secret = 'test-recovery-secret-at-least-32-characters';
	const token = await createRecoveryToken('user-a', 'sess-1', { nowMs: now, secret });

	assert.ok(token);
	assert.equal(
		await verifyRecoveryToken(token, 'user-a', 'sess-1', { nowMs: now + 60_000, secret }),
		true
	);
	assert.equal(
		await verifyRecoveryToken(token, 'user-b', 'sess-1', { nowMs: now + 60_000, secret }),
		false
	);
	assert.equal(
		await verifyRecoveryToken(token, 'user-a', 'sess-2', { nowMs: now + 60_000, secret }),
		false
	);
	assert.equal(
		await verifyRecoveryToken(token, 'user-a', 'sess-1', { nowMs: now + 11 * 60_000, secret }),
		false
	);
	assert.equal(
		await verifyRecoveryToken(`${token}tampered`, 'user-a', 'sess-1', { nowMs: now, secret }),
		false
	);
	assert.equal(await verifyRecoveryToken('1', 'user-a', 'sess-1', { nowMs: now, secret }), false);
});

test('hasRecoveryAmrClaim and extractSessionIdFromJwt inspect verified JWT claims safely', () => {
	const makeJwt = (payload) => {
		const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
		const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
		return `${header}.${body}.sig`;
	};

	const recoveryJwt = makeJwt({ session_id: 'sess-abc', amr: [{ method: 'recovery' }] });
	assert.equal(hasRecoveryAmrClaim(recoveryJwt), true);
	assert.equal(extractSessionIdFromJwt(recoveryJwt), 'sess-abc');
	assert.equal(hasRecoveryAmrClaim(makeJwt({ amr: [{ method: 'oauth' }] })), false);
	assert.equal(hasRecoveryAmrClaim(makeJwt({ amr: [{ method: 'password' }] })), false);
	assert.equal(extractSessionIdFromJwt('not-a-jwt'), null);
});

test('account switching isolates checkpoints and conversation preferences across users', async () => {
	const storage = createMemoryStorage();
	const cp = {
		id: 'cp_1',
		gameId: 7331,
		chapter: 'Chapter 4',
		mission: null,
		location: null,
		note: 'User A private note',
		createdAt: '2026-12-27T00:00:00.000Z',
		updatedAt: '2026-12-27T00:00:00.000Z'
	};
	const conv = {
		'7331': {
			gameId: 7331,
			spoilerMode: /** @type {const} */ ('standard'),
			hintLevel: /** @type {const} */ ('guided'),
			messages: [
				{
					id: 'msg_1',
					role: /** @type {const} */ ('user'),
					content: 'User A private question',
					createdAt: '2026-12-27T00:01:00.000Z',
					model: null,
					incomplete: false,
					spoilerFlagged: false,
					checkpointSnapshot: null
				}
			]
		}
	};

	await saveLibraryState(
		[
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
				addedAt: '2026-12-27T00:00:00.000Z',
				updatedAt: '2026-12-27T00:00:00.000Z'
			}
		],
		[cp],
		conv,
		storage,
		'user-a'
	);

	// Switching to user-b yields empty library, checkpoints, and conversations
	const loadedB = await loadLibraryState(storage, 'user-b');
	assert.equal(loadedB.entries.length, 0);
	assert.equal(loadedB.checkpoints.length, 0);
	assert.deepEqual(loadedB.conversations, {});

	// Switching back to user-a restores user-a's isolated checkpoints and conversations
	const loadedA = await loadLibraryState(storage, 'user-a');
	assert.equal(loadedA.entries.length, 1);
	assert.equal(loadedA.checkpoints.length, 1);
	assert.equal(loadedA.conversations['7331'].spoilerMode, 'standard');
	assert.equal(loadedA.conversations['7331'].messages.length, 1);
});
