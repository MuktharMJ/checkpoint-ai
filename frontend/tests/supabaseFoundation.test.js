import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
	resolveSupabasePublicConfig,
	toSafeUserSummary,
	verifyServerUser
} from '../src/lib/supabase/config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationPath = path.resolve(__dirname, '../../supabase/migrations/0001_initial_schema.sql');
const migration0002Path = path.resolve(
	__dirname,
	'../../supabase/migrations/0002_service_role_catalog_grants.sql'
);

test('resolveSupabasePublicConfig validates public URL and publishable key safely', () => {
	assert.deepEqual(resolveSupabasePublicConfig({}), {
		url: '',
		publishableKey: '',
		configured: false
	});

	assert.deepEqual(
		resolveSupabasePublicConfig({
			PUBLIC_SUPABASE_URL: 'not-a-url',
			PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_123'
		}),
		{
			url: '',
			publishableKey: 'sb_publishable_123',
			configured: false
		}
	);

	assert.deepEqual(
		resolveSupabasePublicConfig({
			PUBLIC_SUPABASE_URL: 'https://example.supabase.co/some/path',
			PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_123'
		}),
		{
			url: 'https://example.supabase.co',
			publishableKey: 'sb_publishable_123',
			configured: true
		}
	);
});

test('verifyServerUser relies on getUser() verification and rejects unverified or errored states', async () => {
	assert.deepEqual(await verifyServerUser(null), { user: null });

	const erroredClient = {
		auth: {
			async getUser() {
				return { data: { user: null }, error: new Error('Invalid JWT') };
			}
		}
	};
	assert.deepEqual(await verifyServerUser(/** @type {any} */ (erroredClient)), { user: null });

	const validClient = {
		auth: {
			async getUser() {
				return {
					data: {
						user: {
							id: 'user-uuid-1',
							email: 'player@example.com',
							user_metadata: { full_name: 'Player One', avatar_url: 'https://example.com/a.png' }
						}
					},
					error: null
				};
			}
		}
	};
	const verified = await verifyServerUser(/** @type {any} */ (validClient));
	assert.equal(verified.user?.id, 'user-uuid-1');
});

test('toSafeUserSummary strips session/token fields and exposes minimal user summary', () => {
	assert.equal(toSafeUserSummary(null), null);

	const summary = toSafeUserSummary(
		/** @type {any} */ ({
			id: 'user-uuid-1',
			email: 'player@example.com',
			aud: 'authenticated',
			app_metadata: { provider: 'google' },
			user_metadata: { full_name: 'Player One', avatar_url: 'https://example.com/a.png' }
		})
	);

	assert.deepEqual(summary, {
		id: 'user-uuid-1',
		email: 'player@example.com',
		user_metadata: {
			full_name: 'Player One',
			avatar_url: 'https://example.com/a.png'
		}
	});
});

/**
 * Structural SQL verification for `0001_initial_schema.sql`.
 * NOTE: Structural checks validate migration DDL/RLS/FK definitions statically;
 * live database integration tests (cross-user RLS, relationship injection, and
 * service_role vs authenticated catalog writes) require a live Postgres/Supabase instance.
 */
test('SQL migration enables RLS, restricts shared games writes, enforces composite FKs, and hardens handle_new_user()', () => {
	const sql = fs.readFileSync(migrationPath, 'utf8');

	const tables = [
		'profiles',
		'user_preferences',
		'games',
		'user_games',
		'checkpoints',
		'conversations',
		'conversation_messages'
	];

	for (const table of tables) {
		assert.match(
			sql,
			new RegExp(`ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY;`),
			`Expected RLS enabled on public.${table}`
		);
	}

	// Shared public.games catalog: SELECT only for clients, no client INSERT/UPDATE/DELETE policies
	assert.match(sql, /ON public\.games FOR SELECT/);
	assert.doesNotMatch(sql, /ON public\.games FOR (INSERT|UPDATE|DELETE|ALL)/);

	// User-owned tables must define all 4 CRUD RLS policies
	for (const table of [
		'profiles',
		'user_preferences',
		'user_games',
		'checkpoints',
		'conversations',
		'conversation_messages'
	]) {
		for (const op of ['SELECT', 'INSERT', 'UPDATE', 'DELETE']) {
			assert.match(
				sql,
				new RegExp(`ON public\\.${table} FOR ${op}`),
				`Expected ${op} RLS policy on public.${table}`
			);
		}
	}

	// Composite ownership foreign keys prevent cross-user relationship injection
	assert.match(
		sql,
		/FOREIGN KEY \(user_game_id, user_id, igdb_id\)\s+REFERENCES public\.user_games \(id, user_id, igdb_id\)/
	);
	assert.match(
		sql,
		/FOREIGN KEY \(conversation_id, user_id\)\s+REFERENCES public\.conversations \(id, user_id\)/
	);

	// Lossless idempotent localStorage v3 migration keys
	assert.match(sql, /CONSTRAINT checkpoints_user_client_id_unique UNIQUE \(user_id, client_id\)/);
	assert.match(
		sql,
		/CONSTRAINT conversation_messages_user_client_id_unique UNIQUE \(user_id, client_id\)/
	);

	// Transaction wrapper
	assert.match(sql, /^[\s\S]*\bBEGIN;/);
	assert.match(sql, /\bCOMMIT;\s*$/);

	// Valid standard SQL expressions + pg_catalog.btrim inside handle_new_user()
	assert.match(sql, /\bNULLIF\(/);
	assert.match(sql, /\bCOALESCE\(/);
	assert.match(sql, /\bpg_catalog\.btrim\(/);
	assert.doesNotMatch(sql, /\bpg_catalog\.(coalesce|nullif|trim)\b/i);

	// Hardened handle_new_user() trigger
	assert.match(sql, /CREATE OR REPLACE FUNCTION public\.handle_new_user\(\)[\s\S]*SECURITY DEFINER[\s\S]*SET search_path = ''/);
	assert.match(sql, /REVOKE ALL ON FUNCTION public\.handle_new_user\(\) FROM PUBLIC;/);
	assert.match(sql, /REVOKE ALL ON FUNCTION public\.handle_new_user\(\) FROM anon, authenticated;/);

	// Explicit least-privilege table grants and revocations
	assert.match(sql, /REVOKE ALL ON TABLE[\s\S]*FROM PUBLIC, anon, authenticated;/);
	assert.match(sql, /GRANT SELECT ON TABLE public\.games TO anon, authenticated;/);
	assert.match(sql, /GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE[\s\S]*TO authenticated;/);
});

test('SQL migration 0002 grants service_role catalog permissions inside a transaction', () => {
	const sql = fs.readFileSync(migration0002Path, 'utf8');
	assert.match(sql, /\bBEGIN;/);
	assert.match(sql, /GRANT SELECT, INSERT, UPDATE ON TABLE public\.games TO service_role;/);
	assert.match(sql, /\bCOMMIT;/);
	assert.doesNotMatch(sql, /\bTO\s+(anon|authenticated|PUBLIC)\b/i);
});
