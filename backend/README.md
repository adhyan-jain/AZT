# AZT Backend (TypeScript + Express + Prisma)

Minimal backend scaffold for All Zone Times MVP.

Quick start (develop):

```bash
cd backend
npm install
cp .env.example .env
# edit .env DATABASE_URL to point to your Postgres
npm run prisma:generate
npm run prisma:migrate
npm run dev
```

APIs (examples):

- `GET /api/editions`
- `GET /api/editions/:slug`
- `POST /api/editions`
- `GET /api/articles`
- `GET /api/articles/:slug`
- `POST /api/articles`
- `PUT /api/articles/:id`
- `DELETE /api/articles/:id`
- `GET /api/regions` / `POST /api/regions`
- `GET /api/communities` / `POST /api/communities`
- `POST /api/upload/pdf` (multipart form file field `file`)
- `POST /api/upload/image` (multipart form file field `file`)

Uploads are stored in `uploads/pdfs` and `uploads/images` and served from `/uploads`.

# AZT Backend (development)

Minimal Express backend scaffold for development. It exposes placeholder endpoints and reads configuration from environment variables.

Setup

```bash
cd backend
npm install
cp .env.example .env
# edit .env and set ADMIN_API_KEY
npm run dev
```

Endpoints

- `GET /health` — simple health check
- `GET /api/articles` — placeholder articles list
- `GET /api/admin/check?key=...` — checks API key against `ADMIN_API_KEY`

Notes

- This is intentionally minimal. Add database, auth, and upload endpoints as needed.
