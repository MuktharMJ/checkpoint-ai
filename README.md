# Checkpoint AI

**Never lose your place.**

Checkpoint AI is a platform-independent, AI-native gaming companion designed for game discovery, personal library and progress tracking, spoiler-aware AI assistance, personalized story recaps, and intelligent game recommendations.

## Technology Stack

- **Frontend:** SvelteKit, JavaScript, Tailwind CSS (`pnpm`)
- **Backend:** Python, FastAPI (`uv`)
- **Planned Integrations:** Supabase PostgreSQL, Supabase Auth, Groq, IGDB

## Project Structure

```text
checkpoint-ai/
├── backend/
│   ├── src/backend/
│   │   ├── __init__.py
│   │   ├── config.py
│   │   └── main.py
│   ├── .env.example
│   └── pyproject.toml
├── frontend/
│   ├── src/
│   │   ├── lib/api.js
│   │   └── routes/+page.svelte
│   ├── .env.example
│   └── package.json
├── .gitignore
└── README.md
```

## Prerequisites

- Node.js 22+
- pnpm 12+
- Python 3.13+
- uv 0.14+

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
Copy-Item .env.example .env
pnpm install
pnpm dev
```

Open `http://localhost:5173` in your browser to view the application and verify the live `/health` connection to the backend.

## Validation Checks

```powershell
# Frontend type/syntax check and production build
cd frontend
pnpm check
pnpm build

# Backend import and app check
cd backend
uv run python -c "from backend.main import app; print(app.title)"
```
