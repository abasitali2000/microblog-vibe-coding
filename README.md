# Vibe — Microblogging (Fastify + TypeScript)

**TL;DR:** Minimal high-performance microblog (Fastify + Postgres + Redis). This repo contains a dev stack with Docker Compose, DB migrations, a small frontend, and an automated test suite (Vitest + Supertest).

---

## Architecture 🧩
- Postgres — authoritative transactional store for users, posts, likes and replies. Migrations live in `migrations/`.
- Redis — cache and fast read store for the feed and per-post data:
  - `global:feed` (sorted set of post IDs with epoch ms score)
  - `post:<id>` (post JSON)
  - `post:<id>:likes_count` (likes counter)
  - `post:<id>:replies` (list of reply JSONs)

This hybrid design keeps writes durable in Postgres and offers very low-latency reads off Redis for the feed.

---

## Quickstart ⚡
Prereqs: Node (v20+ recommended), Docker Desktop.

1. Install deps

   ```bash
   npm ci
   ```

2. Start the dev stack (Postgres + Redis)

   ```bash
   docker compose up -d --force-recreate
   ```

   Note: The `migrations/` directory is mounted into Postgres’ `/docker-entrypoint-initdb.d` so initial migrations are executed when the DB container initializes. To run a migration file manually later, use:

   ```bash
   docker exec -i <postgres-container> psql -U postgres -d vibe -f /docker-entrypoint-initdb.d/002_add_password_hash.sql
   ```

3. Build & start the server

   ```bash
   npm run build
   npm start
   ```

4. Open the tiny frontend: http://localhost:3000/

---

## Environment variables
- `DATABASE_URL` — Postgres connection string (defaults to `postgresql://postgres:postgres@localhost:5432/vibe`).
- `REDIS_HOST` / `REDIS_PORT` — Redis host/port (defaults to `127.0.0.1:6379`).
- `JWT_SECRET` — Signing secret for JWTs (default `dev-secret` in dev only).

---

## Key HTTP Endpoints 🚀
- GET `/health` — basic health-check
- GET `/v1/metrics` — Prometheus exposition
- POST `/auth/register` — register { username, password }
- POST `/auth/login` — login { username, password } → returns `{ token }`
- POST `/v1/posts` — create post (auth required)
- GET `/v1/feed` — latest feed (fast; backed by Redis)
- POST `/v1/posts/:id/like` — like a post (auth required)
- POST `/v1/posts/:id/reply` — reply to post (one-level deep; auth required)
- GET `/v1/posts/:id` — read a post + replies
- GET `/v1/users/:username` — public profile
- GET `/v1/users/:username/posts` — user's posts with likes

---

## Logs 📝
- Structured logs are written to `server.log.json` (JSON lines) and a human-friendly `server.log.md` (Markdown). These files are output artifacts (not committed).

---

## Tests ✅
- Tests are written with **Vitest** and **Supertest** and exercise Auth → Post → Reply → Like → Feed → Profile flows.

To run tests locally (ensure Docker Postgres + Redis are running):

```bash
docker compose up -d
npm ci
npm test
```

The tests are designed to tolerate existing state (they tolerate pre-existing users) but for a fully isolated run you can recreate DB volumes:

```bash
docker compose down -v
docker compose up -d
```

---

## CI
A basic CI workflow exists at `.github/workflows/ci.yml`. It runs `npm ci`, `npm run build` and `npm test`. Consider adding migration checks and DB integration steps as a next improvement.

---

## Next Improvements (Suggestions) ✨
- Add a proper migration runner (e.g., `node-pg-migrate`), and a CI job to apply migrations.
- Add pagination & caching limits for feeds and replies.
- Add more integration tests and teardown/fixtures for fully isolated testing.
- Add log rotation and a small log export helper script.

---

If you'd like, I can add a CI migration job or implement pagination next — tell me which and I'll proceed. 
