# Checkpoint AI — Supabase Database & Security Architecture

This directory contains version-controlled PostgreSQL migrations and SQL integration tests for Checkpoint AI.

## Migration Status & Safe Execution Policy

- **`0001_initial_schema.sql`**: **Already manually applied** to the remote Supabase project (West EU / Ireland) via the Supabase SQL Editor during Sprint 07 Phase 1.
- **`0002_service_role_catalog_grants.sql`**: **Already manually applied** to the remote Supabase project, granting `SELECT, INSERT, UPDATE ON TABLE public.games TO service_role` for trusted backend ingestion.
- **Preventing accidental re-execution**:
  - Treat `0001_initial_schema.sql` and `0002_service_role_catalog_grants.sql` as immutable once applied—do **not** re-run them against the same environment or edit them in place for future schema changes.
  - Place any subsequent schema modifications in new, sequentially numbered migration files (e.g., `0003_<description>.sql`).
  - Note that `CREATE TRIGGER` statements in `0001_initial_schema.sql` (other than `on_auth_user_created`) are not idempotent if re-executed on an already-migrated database.
- **Transaction-based verification**: [0001_rls_and_integrity_test.sql](file:///c:/Users/mjmuk/OneDrive/Desktop/Projects/checkpoint-ai/supabase/tests/0001_rls_and_integrity_test.sql) passed in the Supabase SQL Editor inside `BEGIN; ... ROLLBACK;` with all synthetic test data rolled back.
- **Migration Deletion-History Limitation (Phase 4) & Proposed Tombstone Design**:
  - Neither PostgreSQL nor `localStorage` maintains a cross-device deletion tombstone log. If a user deletes a record in the cloud *before* running a fresh migration from an older device whose `sourceFingerprint` is not yet marked `completed`, the preview treats that local record as eligible for import unless the user dismisses or skips it. During active migration, concurrent cloud deletes are never resurrected (`replace_local` uses conditional `.eq('updated_at', ...)` checks).
  - **Proposed future tombstone design (no schema changes applied yet):** Add a future `0003_deletion_tombstones.sql` table `public.deletion_tombstones (id UUID PRIMARY KEY, user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE, entity_type TEXT NOT NULL, entity_key TEXT NOT NULL, deleted_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (user_id, entity_type, entity_key))` with owner-scoped RLS `SELECT`/`INSERT`/`DELETE` policies. Client deletes would record a tombstone (via trigger or repository helper), and `buildMigrationPreview()` would exclude matching `(entity_type, entity_key)` records by default unless explicitly overridden.

## Schema & Security Highlights

- **Shared `public.games` Catalog**: Stores IGDB metadata once per `igdb_id` (`BIGINT PRIMARY KEY`) to avoid duplicating metadata across users and to provide a canonical foreign key for Sprint 07.5 RAG documents.
  - RLS allows `SELECT` only for `anon` and `authenticated` clients.
  - `INSERT`, `UPDATE`, and `DELETE` are blocked for client roles; only trusted backend infrastructure (`service_role`) may ingest or refresh IGDB records.
- **Composite Ownership Foreign Keys**:
  - `checkpoints` and `conversations` reference `user_games(id, user_id, igdb_id)`, preventing a user from attaching checkpoints or threads to another user's library entry or mismatched `igdb_id`.
  - `conversation_messages` references `conversations(id, user_id)`, preventing cross-user message injection.
- **Hardened `handle_new_user()` Trigger**:
  - Uses `SECURITY DEFINER SET search_path = ''`, fully qualified `public.profiles` and `pg_catalog.*` references, length-bounded metadata extraction, `ON CONFLICT (id) DO NOTHING`, and revokes execute permissions from `PUBLIC`, `anon`, and `authenticated`.

## LocalStorage v3 → PostgreSQL Migration Semantics

- `LibraryEntry.id` (positive IGDB integer) maps to `public.games.igdb_id` and `public.user_games.igdb_id`.
- `LibraryEntry.addedAt` / `updatedAt` map to `user_games.added_at` / `updated_at`.
- `Checkpoint.id` (`cp_<uuid>` or `cp_<ts>_<rand>`) and `ConversationMessage.id` (`msg_<uuid>` or `msg_<ts>_<rand>`) are preserved in `client_id` (`UNIQUE (user_id, client_id)`) so future cloud migration is lossless and idempotent on retries.
- `checkpoints.created_at` is preserved explicitly during migration because latest-checkpoint ordering is derived from `created_at`, not `updated_at`.

## Future Secure IGDB Ingestion & FastAPI Authorization (Phase 3+)

- **Current FastAPI Backend Limitation (Phase 2 Audit → Resolved in Phase 3)**:
  - Phase 3 secures `/api/games/*` and `/api/companion/*` using async **ES256 JWKS** verification (`backend/src/backend/auth.py`).
  - **Process-local rate & budget tracking limitation**: Per-user AI RPM limits, `OPENROUTER_EVAL_BUDGET_USD`, and `CATALOG_MAX_RPM` are tracked in-memory per FastAPI process (using `asyncio.Lock` for concurrency safety). They reset on server restart and are not shared across multiple worker processes; always configure a provider-side credit limit on OpenRouter.
1. **Shared Catalog Ingestion**: When a user adds or views a game, FastAPI fetches/validates normalized IGDB metadata server-side and upserts `public.games` using a server-only Supabase `service_role` client before returning or writing `user_games`.
2. **FastAPI User Authorization**:
   - Frontend sends `Authorization: Bearer <supabase_access_token>` to FastAPI for authenticated endpoints.
   - FastAPI verifies the JWT signature and claims (`aud`, `exp`, `iss`) via Supabase's JWKS endpoint (or Auth `/user` verification) inside a `Depends(get_current_user)` dependency.
   - FastAPI derives `user_id` strictly from the verified JWT `sub` claim—never from client request bodies—and never exposes `service_role` keys to the browser.

## Supabase Email Templates & SMTP Configuration (Password Recovery & Signup)

> **Verification Status**: Callback OTP verification, recovery-token HMAC binding, and `/reset-password` server guards have been verified locally. Live signup email verification and password recovery email round-trip flows remain **unverified end-to-end** until custom SMTP and email templates are configured and tested with an external inbox.

1. **Custom SMTP (Recommended for Production)**:
   - Configure a custom SMTP provider in **Supabase Dashboard → Project Settings → Authentication → SMTP Settings** (e.g., Resend, Postmark, or AWS SES) so verification and recovery emails are not subject to Supabase's default 2-emails/hour built-in rate limit.
2. **Redirect URLs**:
   - Ensure `http://localhost:5173/auth/callback` (and production `https://<domain>/auth/callback`) are listed in **Authentication → URL Configuration → Redirect URLs**.
3. **Email Templates (`Authentication → Email Templates`)**:
   - **Confirm Signup**:
     `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=signup&next=/dashboard`
   - **Reset Password**:
     `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=recovery&next=/reset-password`
4. **Server Recovery Secret (`RECOVERY_COOKIE_SECRET`)**:
   - Set a 32+ character random `RECOVERY_COOKIE_SECRET` in production server environment variables (never prefixed with `VITE_` or `PUBLIC_`) so `cp_recovery_verified` HMAC cookies remain valid across server instances/restarts.

## Live Database Integration Tests (To Run After Applying Migration)

Once `0001_initial_schema.sql` is applied to a local or remote Supabase instance, verify:
1. **Cross-User Isolation**: User B cannot `SELECT`, `INSERT`, `UPDATE`, or `DELETE` User A's `profiles`, `user_preferences`, `user_games`, `checkpoints`, `conversations`, or `conversation_messages`.
2. **Relationship Injection Blocked**: User B cannot insert a `checkpoints` row referencing User A's `user_game_id` (composite FK rejects even if `user_id` matches User B), nor insert into `conversation_messages` referencing User A's `conversation_id`.
3. **Shared Catalog Write Protection**: An `authenticated` client attempting `INSERT`, `UPDATE`, or `DELETE` on `public.games` is rejected by RLS, while `service_role` upserts succeed.
