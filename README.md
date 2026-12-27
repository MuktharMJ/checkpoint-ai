# Checkpoint AI

**Never lose your place.**

Checkpoint AI is a platform-independent, AI-native gaming companion designed for game discovery, personal library and progress tracking, spoiler-aware AI assistance, personalized story recaps, and intelligent game recommendations.

## Technology Stack

- **Frontend:** SvelteKit, Svelte 5, JavaScript, Tailwind CSS v4 (`pnpm`)
- **Backend:** Python 3.13+, FastAPI (`uv`)
- **Database & Auth:** Supabase PostgreSQL (RLS + composite ownership FKs) & Supabase Auth (Google OAuth PKCE + Email/Password)
- **Game Metadata:** IGDB (server-side canonical catalog ingestion)
- **AI Companion:** OpenRouter (SSE streaming & strict spoiler-buffered mode)

## Project Structure

```text
checkpoint-ai/
├── backend/
│   ├── src/backend/
│   │   ├── auth.py              # Async ES256 JWKS JWT verifier
│   │   ├── config.py            # Environment settings & defaults
│   │   ├── main.py              # FastAPI app, CORS, health
│   │   ├── routers/             # Protected /api/games and /api/companion routes
│   │   └── services/            # IGDB, OpenRouter, Supabase service_role catalog
│   ├── tests/
│   ├── .env.example
│   └── pyproject.toml
├── frontend/
│   ├── src/
│   │   ├── hooks.server.js      # Server-side Supabase session & getUser() guard
│   │   ├── lib/
│   │   │   ├── auth/            # Redirect sanitizer & HMAC recovery tokens
│   │   │   ├── components/      # AppShell, Library, Checkpoints, Companion, Migration
│   │   │   ├── migration/       # v1/v2/v3 detector & resumable PostgreSQL runner
│   │   │   ├── repositories/    # RLS-scoped paginated cloud repository
│   │   │   └── stores/          # Svelte 5 library/companion stores & durable queue
│   │   └── routes/              # Public landing/auth & verified (app) routes
│   ├── tests/
│   ├── .env.example
│   └── package.json
├── supabase/
│   ├── migrations/              # Versioned PostgreSQL schema & grants
│   ├── tests/                   # Transaction-based SQL RLS/FK integration test
│   └── README.md
└── README.md
```

## Prerequisites

- Node.js 22+
- pnpm 12+
- Python 3.13+
- uv 0.14+
- Supabase project (migrations in `supabase/migrations/` applied)
- Twitch/IGDB & OpenRouter credentials (backend only)

## Environment Variables

- **Backend (`backend/.env` from `backend/.env.example`):**
  - `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET` (IGDB metadata)
  - `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `OPENROUTER_EVAL_BUDGET_USD` (AI companion)
  - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_AUDIENCE` (JWKS auth & catalog upserts; never expose `service_role` to the frontend)
  - `CORS_ORIGINS` (comma-separated allowed origins, e.g. `http://localhost:5173`)
- **Frontend (`frontend/.env.local` from `frontend/.env.example`):**
  - `PUBLIC_SUPABASE_URL`, `PUBLIC_SUPABASE_PUBLISHABLE_KEY`
  - `RECOVERY_COOKIE_SECRET` (32+ char server-only secret for `cp_recovery_verified` HMAC cookies)
  - `VITE_API_BASE_URL` (optional; defaults to `http://localhost:8000`)

## Local Development

### 1. Backend (FastAPI)

```powershell
cd backend
Copy-Item .env.example .env
uv sync
uv run uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

Verify health endpoint:

```powershell
Invoke-RestMethod http://127.0.0.1:8000/health
```

### 2. Frontend (SvelteKit)

```powershell
cd frontend
Copy-Item .env.example .env.local
pnpm install
pnpm dev --host localhost --port 5173
```

Open `http://localhost:5173` in your browser (use `localhost`, not `127.0.0.1`, consistently during OAuth PKCE flows).

## Validation Checks

```powershell
# Frontend unit tests, type/syntax check, and production build
cd frontend
node --test tests/checkpointStorage.test.js tests/companionStorage.test.js tests/companionUi.test.js tests/supabaseFoundation.test.js tests/authFoundation.test.js tests/cloudSync.test.js tests/localMigration.test.js
pnpm check
pnpm build

# Backend tests
cd ..\backend
uv run pytest -v
```

## Security Guarantees & Production Prerequisites

- **Verified guarantees:** FastAPI ES256-only JWKS verification (`exp`/`iss`/`aud`/`sub`/`role`), RLS + composite ownership FKs across all 7 PostgreSQL tables, server-verified `getUser()` route guards, session-bound HMAC recovery cookies, XSS-safe Markdown rendering (`0` `{@html}` sinks), and `service_role` isolation on the backend.
- **Production prerequisites:** Configure custom SMTP + email templates in Supabase for signup/recovery round-trips, set a strong `RECOVERY_COOKIE_SECRET`, restrict `CORS_ORIGINS` to production HTTPS origins, configure a provider-side OpenRouter credit limit, and note that FastAPI rate limits / AI budgets are process-local in single-worker deployments (see [supabase/README.md](supabase/README.md)).
