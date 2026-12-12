# FormFlow — Typeform Clone

A full-stack, conversational form builder and analytics platform inspired by Typeform. Built with **Next.js (TypeScript)**, **Python (FastAPI)**, and **SQLite**.

---

## Features

- **User Authentication & Isolated Workspaces**: Sign up with name, email, and password (hashed with PBKDF2-HMAC-SHA256) or log in using server-side Bearer session tokens. Each user has an isolated **My Forms** workspace, while **Templates** are shared and copyable into any user's workspace.
- **Workspace Dashboard**: View your forms, search by title/description, filter by `Published` / `Draft`, create new forms, rename, duplicate, delete with confirmation, and copy shareable public links.
- **3-Pane Form Builder**:
  - **8 Question Types**: Short text, Long text, Multiple choice, Dropdown, Email, Number, Yes/No, and Rating (1–5 stars).
  - **Drag-and-Drop Reordering**: Reorder questions smoothly with `@dnd-kit` and persist order to SQLite.
  - **Question Settings**: Toggle required fields, edit help text/descriptions, and manage choice options.
  - **Live Preview**: Interactive preview modal + live center stage editor with autosave status.
- **Public Respondent Experience (`/f/[id]`)**:
  - No login required.
  - One question displayed at a time with smooth slide transitions and a progress bar.
  - Full keyboard navigation (`Enter` to advance, `Shift+Enter` for multiline text, `ArrowUp`/`ArrowDown`, and `Y`/`N`, `1–5`, `A–Z` shortcuts).
  - Client-side & server-side validation for required fields, emails, numbers, and choices.
  - Thank-you screen upon submission.
- **Responses & Analytics (`/forms/[id]/responses`)**:
  - Summary tab with option distribution bars, rating averages, and number statistics (average, min, max).
  - Submissions tab with timestamps and an individual response detail viewer.
- **Pre-Seeded Sample Data**: Automatically seeds 2 published forms (*Customer Product Feedback* and *Tech Conference 2026 Registration*) with sample responses on first startup.

---

## Technology Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, Lucide Icons, `@dnd-kit` |
| **Backend** | Python 3.12, FastAPI, SQLAlchemy 2.0, Pydantic v2, Uvicorn |
| **Database** | SQLite (local development, with `PRAGMA foreign_keys=ON` and `ON DELETE CASCADE`), Neon PostgreSQL (production) |
| **Testing** | Pytest + FastAPI `TestClient` (backend), TypeScript + ESLint + Next.js build (frontend) |

---

## Folder Structure

```text
typeform-clone/
├── backend/
│   ├── app/
│   │   ├── main.py              # FastAPI app, CORS, lifespan startup & /health
│   │   ├── config.py            # Environment settings (DATABASE_URL, CORS_ORIGINS, AUTO_SEED)
│   │   ├── database.py          # SQLAlchemy engine, SessionLocal, FK pragma
│   │   ├── models.py            # ORM models: Form, Question, Response, Answer
│   │   ├── schemas.py           # Pydantic v2 validation & serialization schemas
│   │   ├── seed.py              # Idempotent sample data seeder
│   │   └── routers/
│   │       ├── forms.py         # Form CRUD, publish/draft, duplicate
│   │       ├── questions.py     # Question CRUD & drag-and-drop reorder
│   │       └── responses.py     # Public submission, listing & analytics
│   ├── tests/
│   │   └── test_api.py          # Automated backend test suite
│   ├── requirements.txt
│   ├── render.yaml              # Render free-tier deployment blueprint
│   ├── Procfile                 # Process command for Railway/Render
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── app/
│   │   │   ├── page.tsx                         # Dashboard
│   │   │   ├── builder/[id]/page.tsx            # Form Builder & Live Preview
│   │   │   ├── f/[id]/page.tsx                  # Public Respondent Experience
│   │   │   └── forms/[id]/responses/page.tsx    # Responses & Analytics
│   │   ├── components/          # Reusable Modal, Toast, QuestionInput, SortableQuestionItem
│   │   ├── lib/api.ts           # Typed REST API client
│   │   └── types/form.ts        # Shared TypeScript interfaces
│   ├── vercel.json              # Vercel deployment configuration
│   └── .env.example
└── README.md
```

---

## Architecture & Database Schema

The frontend communicates exclusively with the FastAPI REST API over JSON (`NEXT_PUBLIC_API_URL`). All form definitions, question orderings, and respondent submissions are stored relationally in SQLite.

### Database Relationships

- **`forms`** `1 ─── *` **`questions`** (`form_id` FK → `forms.id`, `ON DELETE CASCADE`)
- **`forms`** `1 ─── *` **`responses`** (`form_id` FK → `forms.id`, `ON DELETE CASCADE`)
- **`responses`** `1 ─── *` **`answers`** (`response_id` FK → `responses.id`, `ON DELETE CASCADE`)
- **`questions`** `1 ─── *` **`answers`** (`question_id` FK → `questions.id`, `ON DELETE CASCADE`)

---

## API Endpoints

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/health` | Service health check (`{"status": "ok"}`) |
| `POST` | `/api/auth/register` | Register a new user and issue a session token |
| `POST` | `/api/auth/login` | Authenticate an existing user and issue a session token |
| `POST` | `/api/auth/logout` | Invalidate the active session token |
| `GET` | `/api/auth/me` | Get the currently authenticated user |
| `GET` | `/api/templates` | List shared form templates |
| `POST` | `/api/templates/{id}/use` | Copy a template into the authenticated user's workspace |
| `GET` | `/api/forms` | List all forms with question & response counts |
| `POST` | `/api/forms` | Create a new draft form with a starter question |
| `GET` | `/api/forms/{id}` | Get full form details and ordered questions |
| `PATCH` | `/api/forms/{id}` | Rename, update description, or publish/unpublish |
| `DELETE` | `/api/forms/{id}` | Delete a form and cascade all questions/responses |
| `POST` | `/api/forms/{id}/duplicate` | Duplicate a form and its questions as a draft |
| `POST` | `/api/forms/{id}/questions` | Add a question (any of the 8 types) |
| `PATCH` | `/api/forms/{id}/questions/{qid}` | Update question title, type, options, required, help text |
| `DELETE` | `/api/forms/{id}/questions/{qid}` | Delete a question and re-index remaining questions |
| `PUT` | `/api/forms/{id}/questions/reorder` | Persist drag-and-drop question ordering |
| `POST` | `/api/forms/{id}/responses` | Submit a public response (validates published status & answers) |
| `GET` | `/api/forms/{id}/responses` | List all responses for a form |
| `GET` | `/api/forms/{id}/responses/{rid}` | Get a single response with all answers |
| `GET` | `/api/forms/{id}/analytics` | Get per-question statistics and distributions |

---

## Local Setup & Running

> **Recommended Startup Order:** Always start the **FastAPI backend first**, verify `http://localhost:8000/health` returns `{"status":"ok"}`, and **then** start the **Next.js frontend**.

### 1. Start the Backend First (FastAPI + SQLite)

```bash
cd backend
python -m venv .venv

# Windows (PowerShell):
.\.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

pip install -r requirements.txt
cp .env.example .env   # Optional: customize DATABASE_URL or CORS_ORIGINS
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

> **Windows Note:** Using `--host 0.0.0.0` ensures Uvicorn accepts `localhost` connections reliably on Windows across both IPv4 (`127.0.0.1`) and IPv6 (`::1`) browser resolutions.

Verify the backend is healthy before starting the frontend:
- Open `http://localhost:8000/health` → should return `{"status":"ok"}`.
- Interactive Swagger API docs are available at `http://localhost:8000/docs`.
- On first startup, `AUTO_SEED=true` automatically initializes `typeform.db` and seeds 2 published sample templates with responses (only when no templates exist).

### 2. Start the Frontend Second (Next.js)

```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000` in your browser.

### 3. Registering, Logging In, and Using FormFlow
1. Visiting `http://localhost:3000` when signed out redirects you to `/login`.
2. Click **Sign up** to create your own account (Full Name, Email, Password of at least 6 characters) — you will start with an empty **My Forms** dashboard and full access to **Templates**.
3. Alternatively, log in using the **Demo Account Credentials** below.
4. Click **Templates** → **Use Template** to copy a pre-built form into your workspace, or **Create form** to start from scratch.
5. Published forms at `/f/{form_id}` remain publicly accessible without requiring respondents to log in.

### Demo Account Credentials
- **Email**: `creator@formflow.app`
- **Password**: `password123`

> **Important Notice:**
> - These are **public demo credentials** for evaluation and testing.
> - Anyone can use them to access the shared demo account.
> - Other users may modify or delete the demo account's forms and responses.
> - The account contains **sample data only**. Never enter private, personal, or sensitive information.
> - Evaluators can also create their own isolated account using **Sign up**.

---

## Environment Variables

### Backend (`backend/.env`)
- `DATABASE_URL` — SQLAlchemy database URL. Uses local SQLite by default (`sqlite:///./typeform.db`), and supports PostgreSQL/Neon in production (`postgresql://user:password@ep-xxx.region.aws.neon.tech/neondb?sslmode=require`).
- `CORS_ORIGINS` — Comma-separated allowed frontend origins (default: `http://localhost:3000,http://127.0.0.1:3000`)
- `AUTO_SEED` — Set to `true` to seed sample templates when no templates exist (default: `true`)

### Frontend (`frontend/.env.local`)
- `NEXT_PUBLIC_API_URL` — Base URL of the FastAPI backend (default: `http://127.0.0.1:8000`)

---

## Testing

### Backend Tests
```bash
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

### Frontend Checks & Build
```bash
cd frontend
npx tsc --noEmit
npm run lint
npm run build
```

---

## Deployment Instructions (Free Tier: Neon + Render + Vercel)

### 1. Database (Neon PostgreSQL — Free Tier)
1. Create a free project in [Neon](https://neon.tech).
2. Copy the PostgreSQL connection string (`postgresql://USER:PASSWORD@ep-xxx.region.aws.neon.tech/neondb?sslmode=require`).

### 2. Backend (Render — Free Tier)
1. Push this repository to GitHub.
2. In Render, create a **Web Service** (or Blueprint) pointing to `backend/` (uses `backend/render.yaml` on `plan: free`).
3. Set these Environment Variables in Render:
   - `DATABASE_URL`: Your Neon PostgreSQL connection string (with `?sslmode=require`).
   - `AUTO_SEED`: `true` (automatically creates tables and seeds templates on first startup).
   - `CORS_ORIGINS`: Your deployed Vercel frontend URL (e.g., `https://your-app.vercel.app`).

### 3. Frontend (Vercel — Free Tier)
1. Import the GitHub repository into Vercel and set the **Root Directory** to `frontend`.
2. Add the environment variable `NEXT_PUBLIC_API_URL` pointing to your deployed Render backend URL (e.g., `https://typeform-clone-api.onrender.com`).
3. Deploy — Vercel uses `frontend/vercel.json` automatically.

---

## Known Limitations & Assumptions

- **Database Support**: Local development uses SQLite (`typeform.db`) for zero-setup convenience; production deployments use Neon PostgreSQL via `DATABASE_URL` so data persists across free-tier Render restarts/redeploys.
- **Render Free Tier Cold Starts**: Free Render services spin down after inactivity, so the first request after idle may take ~30–50 seconds.
