# Implementation Plan — Microblogging Web App
**TL;DR:** Small, focused 3‑phase plan (Skeleton → Core Features → Polish). The critical pino transport that writes `server.log.json` and `server.log.md` will be implemented in `src/lib/logging` during Phase 1 so logs are available from day one.

---

## Phase 1 — Skeleton (Fastify + TS + Docker Compose + Logging) ✅
- [ ] Initialize repo metadata: README, LICENSE, CODE_OF_CONDUCT, `.gitignore`.
- [ ] Initialize project: `package.json`, TypeScript, `tsconfig.json`, ESLint, Prettier.
- [ ] Add Fastify skeleton (`src/server.ts`) and basic route scaffold (`src/api/`).
- [ ] Add Dockerfile(s) and `docker-compose.yml` with Postgres + Redis services.
- [ ] Add DB migrations tooling (e.g., `node-pg-migrate` / `Knex`) and initial DB schema (Users, Posts, Likes) — *DB Schema must be applied before Post Routes*.
- [ ] Implement logging core: add `pino` and create transport module stub at `src/lib/logging` that writes both `server.log.json` and `server.log.md` in real-time (handles buffering/backpressure and file rotation plan).
- [ ] Expose health (`/v1/health`) and metrics (`/v1/metrics`) endpoints and wire request logging to pino (depends on logging infra).
- [ ] Add basic CI skeleton (lint + unit test step) and local dev scripts (`npm run start:dev`, `npm run docker:up`).
- [ ] Add simple End‑to‑End smoke script (curl or Playwright smoke) to validate basic server + docker-compose stack.

## Phase 2 — Core Features (Auth, Posts, Feed) ⚙️
- [ ] Implement Auth: register / login, password hashing, JWT issuance & middleware — *Auth must be in place before protected endpoints*.
- [ ] User profile endpoints (read/update) and user fixtures for tests.
- [ ] Posts: create POST `/v1/posts` (DB write to Postgres) with validation (max 280 chars) — *DB Schema must exist before implementing Post Routes*.
- [ ] Background worker or stream (Redis Stream / simple worker) that receives Post events and pushes to Redis sorted set `global:feed` (score = epoch ms) and stores minimal post JSON in Redis for fast reads.
- [ ] Feed retrieval: GET `/v1/feed?cursor=&limit=` implementing cursor-based pagination (ZREVRANGEBYSCORE pattern); fallback to Postgres on cache miss.
- [ ] Likes & Replies: endpoints and counters (idempotent); consider eventual consistency and background increments.
- [ ] Integration tests covering auth → create post → feed retrieval flow (use test Postgres + Redis via docker-compose or testcontainers).
- [ ] Add Post and Feed documentation (OpenAPI / simple README snippets).

## Phase 3 — Polish (Testing, Perf, Docs) ✨
- [ ] Unit tests: achieve core 80%+ coverage for services and critical logic (Vitest recommended).
- [ ] Load tests: add k6 scripts and an Autocannon smoke harness; define performance gates for CI (e.g., p95 thresholds).
- [ ] E2E: Playwright scenarios for critical flows; record video/traces on failure.
- [ ] Security & hardening: rate limiting (Redis sliding window), security headers, input sanitization, dependency scanning in CI.
- [ ] CI/CD: finalize pipelines (build, test, docker image publish), staging deploy script, and rollback procedures.
- [ ] Logging ops: implement log rotation/archival and local README for `server.log.json` and `server.log.md` formats; provide a small `scripts/export-logs-md.sh` helper to extract period logs.
- [ ] Monitoring: finalize Prometheus metrics and Grafana dashboards (local/CI smoke alerts), add basic SLO-based alerts.
- [ ] Post‑mortem & docs: internal runbook for failures, GDPR deletion flow docs, and contributor guide.

---

## Notes & Dependencies 🔧
- Code layout recommendation: `src/api/` for routes, `src/services/` for business logic, `src/lib/` for infra (include `src/lib/logging`), `src/workers/` for background jobs, `tests/` for test suites.
- Critical dependency: **Implement logging transport in Phase 1** so server log files (`server.log.json` / `server.log.md`) are available during development and tests.
- Keep tasks small and check them off as completed; link PRs to checklist items for traceability.

---

*File created: `implementation_plan.md` — paused for review.*
