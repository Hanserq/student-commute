# Student Commute Matcher — Backend

FastAPI service and matching/rebalancing engine covering all 5 challenges in `PLAN.md`.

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

## Run Automated Tests

```bash
cd backend
uv run pytest -v
```

## API Endpoints

| Method | Endpoint | Challenge | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | — | Health check |
| `GET` | `/locations` | 1 | Preset campus pickup hubs & coordinates |
| `POST` | `/demo/seed?auto_match=true` | 5 | Reset and load 36 synthetic rush-hour trips |
| `POST` | `/demo/reset` | — | Clear all state |
| `GET` | `/state` | All | Full snapshot (`trips`, `groups`, `unmatched_trips`, `rebalance_log`, `savings`) |
| `GET` | `/trips` | 1 | List trips (optional `?status=active\|matched\|cancelled`) |
| `POST` | `/trips` | 1 | Register a trip (`?auto_match=true\|false`) |
| `POST` | `/match` | 2, 3 | Group routes respecting seat, time-window, and per-person detour limits |
| `POST` | `/trips/{trip_id}/cancel` | 4 | Cancel driver/rider and rebalance affected riders |
| `GET` | `/groups` | 2, 3 | List matched carpool & cab-pool groups |
| `GET` | `/savings` | 5 | Return distance saved, cost saved (INR), CO₂ saved, and gate reduction |
