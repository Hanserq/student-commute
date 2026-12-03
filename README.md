# Student Commute Matcher

Smart campus commute matcher built with **Next.js (App Router) + TypeScript + CSS**, **Firebase Google Sign-In**, and **Cloud Firestore**.

## Features (All 5 Challenges)
1. **Register Trips** — Capture role (`driver`, `rider`, `cab_pool`), direction (`to_campus` / `from_campus`), origin/destination hubs, departure time window, seats, and max detour (`km`).
2. **Match Routes** — Group students by time-window overlap and en-route pickup compatibility (both carpools and shared cab pools).
3. **Respect Limits** — Strictly enforce seat capacity and per-person detour + time-window limits.
4. **Rebalance** — Automatically re-match stranded riders into open vehicles or fallback cab pools when a driver or rider cancels, with a live audit log.
5. **Demonstrate Savings** — Deterministic 36-student morning rush dataset proving distance saved, cost saved (₹), CO₂ avoided, and campus gate vehicle reduction.

## Run Locally

```bash
npm install
npm run dev
```

Open **http://localhost:3000**.

- **Tests & Build:**
  ```bash
  npm test
  npm run typecheck
  npm run build
  ```

## Vercel & Firebase Deployment

- **Firebase:** Enable Google Sign-In + Firestore in your Firebase project (`student-commute-09`).
- **Vercel Environment Variables:** Only **one** secret is required:
  - `FIREBASE_SERVICE_ACCOUNT_JSON` — single-line JSON from *Firebase Console → Project settings → Service accounts → Generate new private key*.
  - Without it, the app automatically runs in in-memory mode so preview and local demos work immediately.
