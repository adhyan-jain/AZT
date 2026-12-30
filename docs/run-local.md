# Run locally

Everything runs against local Docker. Never use `backend/.env` or `frontend/.env.local`.

## Backend (port 4000)
```sh
docker compose up -d --wait
cd backend
cp -n .env.development.example .env.development.local
npm install
npm run db:migrate
npm run seed:dev     # invented content only; safe to run again
npm run dev
```

Seeded login: `admin@example.invalid` / `local-only-admin-1`.

An admin must set up an authenticator app at first sign-in. To skip that locally, start with `MFA_REQUIRED=false npm run dev`.

The seed creates one live issue (3 pages), tags, and six stories: four live, one in review, one draft.

`npm run dev` also runs scheduled story releases. `edition.prepare` jobs (uploaded PDFs) need the Python worker.

## Frontend (port 3000)
```sh
cd frontend
npm install
npm run dev          # proxies /api to BACKEND_URL, default http://localhost:4000
```

## Checks
```sh
./check.sh backend
```
