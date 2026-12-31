# Run locally

Everything runs against local Docker. Never use `backend/.env` or `frontend/.env.local`.

## Backend (port 4000)
```sh
docker compose up -d --wait postgres storage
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

`npm run dev` also runs scheduled story releases.

## Worker
The Python worker is what processes uploaded PDFs: page previews, page text and story extraction.
Without it an upload stays in "checking". Run the backend's `npm run db:migrate` first, then from the
repository root:
```sh
docker compose up -d --build --wait worker   # build and start; run again after changing worker/
docker compose logs -f worker                # one line per job and file
docker compose stop worker
```
It uses the `azt_dev` database and local storage, and publishes no port.

## Frontend (port 3000)
```sh
cd frontend
npm install
npm run dev          # proxies /api to BACKEND_URL, default http://localhost:4000
```

## Checks
```sh
./check.sh backend
./check.sh frontend  # builds into frontend/.next: stop a running `next start` first
./check.sh worker
```

## Generated API and policy reference

From `backend/`, run `npm run docs:generate` when routes, schemas, permissions or state transitions change. Run `npm run docs:check` to compare the generated files with the working tree. These two commands work without Postgres or object storage. See the [role matrix](generated/role-matrix.md), [state diagrams](generated/state-diagrams.md), [OpenAPI](generated/openapi.json), [typed client](generated/client.ts) and [interface examples](api-examples-v1.md).
