# Student Commute Matcher — Backend

FastAPI service and matching/rebalancing engine covering all 5 challenges in `PLAN.md`, with **Firebase Google Sign-In**, **Cloud Firestore persistence**, and **Vercel serverless deployment**.

## Quickstart (Recommended with `uv`)

```bash
cd backend
uv sync --python 3.12
uv run uvicorn app.main:app --reload --port 8000
```

Interactive Swagger docs: **http://127.0.0.1:8000/docs**

### Alternative (`pip`)

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

## Firebase (Google Auth + Firestore) Setup

1. In [Firebase Console](https://console.firebase.google.com/), create/select your project.
2. **Enable Google Auth:** *Authentication → Sign-in method → Google → Enable*.
3. **Create Firestore Database:** *Build → Firestore Database → Create database*.
4. **Download Service Account Key:** *Project Settings → Service accounts → Generate new private key* (never commit this file!).
5. Copy `.env.example` to `.env` (for local dev) or set the env vars in Vercel:
   - `FIREBASE_PROJECT_ID`
   - `FIREBASE_SERVICE_ACCOUNT_JSON` (or `FIREBASE_SERVICE_ACCOUNT_PATH=./serviceAccountKey.json` locally)
   - `REQUIRE_AUTH=true` (when enforcing Google Sign-In Bearer tokens on write routes; keep `false` for open Swagger demo mode)

> Without Firebase credentials, the backend automatically uses the in-memory `CommuteStore` so local testing and `pytest` run cleanly offline.

## Deploy Backend to Vercel

1. Import `Hanserq/student-commute` in the Vercel Dashboard.
2. Set **Root Directory** to `backend`.
3. Add `FIREBASE_PROJECT_ID`, `FIREBASE_SERVICE_ACCOUNT_JSON`, `REQUIRE_AUTH`, and `ALLOWED_ORIGINS` under **Environment Variables**.
4. Deploy (`backend/vercel.json` routes all paths to `backend/api/index.py`).

## Run Automated Tests

```bash
cd backend
uv run pytest -v
```

## API Endpoints

| Method | Endpoint | Challenge | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | — | Health check + active storage (`memory`/`firestore`) & auth mode |
| `GET` | `/auth/me` | — | Verify `Authorization: Bearer <firebase_id_token>` & return Google profile |
| `GET` | `/locations` | 1 | Preset campus pickup hubs & coordinates |
| `POST` | `/demo/seed?auto_match=true` | 5 | Reset and load 36 synthetic rush-hour trips |
| `POST` | `/demo/reset` | — | Clear all state |
| `GET` | `/state` | All | Full snapshot (`trips`, `groups`, `unmatched_trips`, `rebalance_log`, `savings`) |
| `GET` | `/trips` | 1 | List trips (optional `?status=active\|matched\|cancelled`) |
| `POST` | `/trips` | 1 | Register a trip (`?auto_match=true\|false`), binds verified Google user if signed in |
| `POST` | `/match` | 2, 3 | Group routes respecting seat, time-window, and per-person detour limits |
| `POST` | `/trips/{trip_id}/cancel` | 4 | Cancel driver/rider and rebalance affected riders |
| `GET` | `/groups` | 2, 3 | List matched carpool & cab-pool groups |
| `GET` | `/savings` | 5 | Return distance saved, cost saved (INR), CO₂ saved, and gate reduction |
