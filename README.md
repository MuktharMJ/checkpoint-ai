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

## RAG Architecture & Evaluation (Sprint 08)

- **Vector Storage & Retrieval:** `supabase/migrations/0003_rag_knowledge_pgvector.sql`, `0004_fix_rag_rpc_ambiguity.sql`, and `0005_rag_semantic_retrieval_rpc.sql` store `1536`-dimension `openai/text-embedding-3-small` embeddings in `public.knowledge_chunks` with HNSW cosine indexing, composite `(source_id, igdb_id)` integrity, and `service_role`-only access via `public.match_knowledge_chunks(...)`.
- **Spoiler-Aware Grounding:** `backend/src/backend/services/rag_retrieval.py` deterministically maps player checkpoints to `max_progression_order` and `allowed_spoiler_levels` (defaulting ambiguous/missing checkpoints to `0` / `['none']`), injects retrieved excerpts inside randomized untrusted-context delimiters, and emits DB-verified citations persisted in `public.conversation_messages`.

### Reproducible Evaluation Commands

```powershell
# Offline deterministic boundary & dataset check (zero API cost)
cd backend
uv run python -m backend.services.rag_eval --mode deterministic

# Live 24-case retrieval + representative A/B generation evaluation (budget-capped)
uv run python -m backend.services.rag_eval --mode live --budget-usd 0.02
```

### Measured Live Evaluation Results (`$0.00000544` Total Cost)

- **Dataset:** `backend/data/rag_eval_dataset.json` (`24` cases across Hades `113112`, Elden Ring `119133`, Uncharted 4 `7331`, and unsupported/irrelevant/injection/out-of-coverage cases).
- **Deterministic Retrieval Metrics:** Progression boundary accuracy `1.0` (`24/24`), avg retrieval precision `0.7262`, avg retrieval recall `0.9286`, citation validity `1.0`, spoiler leakage `0.0`, abstention accuracy `0.5714` (`4/7` — all unsupported/off-topic queries abstained, while 3 same-game out-of-coverage queries matched earlier same-game chunks above the `0.25` similarity threshold).
- **A/B Generation Subset (`openrouter/free`):** `rag_enabled` achieved `3/3` heuristic keyword hits on supported games with `0` spoiler leaks (`rag_disabled`: `1/3`, plus `1` `empty_response` on GTA V). Note: `openrouter/free` routed dynamically across multiple free models (`nvidia/nemotron-3.5-super-vl:free`, `recursive/flint-v1.1:free`, `particle-ai/particle-1:free`, `liquid/lfm-3-1.7b:free`), and keyword hits are deterministic heuristics rather than human-reviewed factual accuracy.

### Known RAG Limitations

- The curated corpus contains `9` chunks across `3` games; unsupported titles fall back to `General Knowledge`.
- Nonlinear progression mapping (`Hades`, `Elden Ring`) uses conservative keyword matching over checkpoint fields and restricts ambiguous checkpoints to spoiler-free mechanics (`progression_order = 0`).
- Same-game queries outside curated chapter coverage can still retrieve earlier chunks above `0.25` cosine similarity; `Sources Retrieved` indicates retrieved context rather than claim-level fact-checking.

## Security Guarantees & Production Prerequisites

- **Verified guarantees:** FastAPI ES256-only JWKS verification (`exp`/`iss`/`aud`/`sub`/`role`), RLS + composite ownership FKs across all 7 PostgreSQL tables, server-verified `getUser()` route guards, session-bound HMAC recovery cookies, XSS-safe Markdown rendering (`0` `{@html}` sinks), and `service_role` isolation on the backend.
- **Production prerequisites:** Configure custom SMTP + email templates in Supabase for signup/recovery round-trips, set a strong `RECOVERY_COOKIE_SECRET`, restrict `CORS_ORIGINS` to production HTTPS origins, configure a provider-side OpenRouter credit limit, and note that FastAPI rate limits / AI budgets are process-local in single-worker deployments (see [supabase/README.md](supabase/README.md)).
