# Research & Requirements: High‑Performance Microblogging Web App (Node.js)
**Date:** 2026-01-21

---

## Executive summary ✅
This report evaluates current (2024–2026) best options for building a high‑performance, globally‑scoped microblogging (Twitter‑like) app using Node.js backends. For raw HTTP performance and developer ergonomics I recommend **Fastify (v4+)** for the HTTP layer, **Redis** (hot feed, cache, sorted sets) + **Postgres** (transactional storage) and **ClickHouse** (analytics/long‑term aggregation) as the data platform, and **pino** (app logs) for fast structured logging that will be written locally to both JSON and Markdown files via a custom transport. For testing and perf: **Vitest/Playwright** for functional/E2E, **k6** and **Autocannon** for load. Rationale: Fastify leads Node frameworks on throughput & low overhead, Redis gives sub‑ms access to sorted / time‑ordered feeds, Postgres provides ACID durability and developer productivity, ClickHouse excels at analytics at scale. Key observability is OpenTelemetry for traces and metrics, and a local log transport that writes both structured JSON and human‑readable Markdown in real time.

---

## Research Findings (comparative analysis)

### A) High-performance Node.js frameworks
Shortlist: Fastify, Express, Nest (with Fastify), Koa, Deno alternatives (Deno/Opine, Deno Fresh).
- Fastify
  - Pros: Extremely low overhead, schema-based validation/serialization (AJV), built-in plugin and lifecycle system, high throughput in Node.js benchmarks. Good TypeScript support.
  - Cons: Less middleware ecosystem than Express (but growing); different plugin model requires learning.
  - Sources: Fastify docs/blog (v4) (https://fastify.dev), benchmark mentions (TechEmpower), comparisons (NearForm carry‑forward articles).
- Express
  - Pros: Ubiquity, ecosystem, easy to onboard, stable, minimal.
  - Cons: Not tuned for maximum throughput (higher per-request overhead than Fastify), middleware-based JSON serialization is slower.
  - Sources: Express docs (https://expressjs.com), TechEmpower results.
- Nest (with Fastify adapter)
  - Pros: Enterprise patterns, DI, modularity; combine Nest structure with Fastify performance.
  - Cons: Added abstraction and complexity; slightly more boilerplate.
  - Sources: Nest docs (https://nestjs.com), TechEmpower (nestjs-fastify entry).
- Koa
  - Pros: Minimal and modern middleware with async/await; lightweight.
  - Cons: Smaller ecosystem and less explicit performance optimizations.
  - Sources: Koa docs (https://koajs.com)
- Deno
  - Pros: Modern runtime, built‑in TypeScript, security model.
  - Cons: Smaller ecosystem, not as battle‑tested for large Node-like ecosystems.
  - Sources: https://deno.com

Benchmarks & notes:
- TechEmpower shows many frameworks and the overhead differences (consistent with Node‑specific benchmarks showing Fastify often beating Express) — TechEmpower: https://www.techempower.com/benchmarks/
- Engineering articles (NearForm) and Fastify blog posts comparing throughput & latency show Fastify’s advantages for JSON APIs.

Winner: Fastify (or Nest + Fastify for team structure). Reasons: best practical throughput while keeping developer ergonomics (schemas, plugins) and easy TypeScript adoption.

---

### B) Databases & storage for feed architecture
Shortlist: Postgres, Redis, RocksDB, SQLite, ClickHouse, ScyllaDB, DynamoDB, Tigris

Key options and tradeoffs:
- Redis (primary hot feed store + cache)
  - Pros: sub‑ms reads, sorted sets for time/score ordering (ZADD/ZREVRANGEBYSCORE), RedisJSON, Streams, Geo & Pub/Sub. Managed Redis Cloud offers clustering and active‑active geo. Ideal for hot, precomputed timeline slices and cursor pagination.
  - Cons: Cost for large datasets in memory; needs eviction / hot/cold tiering or Redis on Flash for large data.
  - Sources: Redis docs https://redis.io
- Postgres (transactional store)
  - Pros: ACID, mature indexes, JSONB for flexible fields, reliable storage for posts, user records, and durability. Using partitioning and proper indexing handles time-series posts. Supported by many ORMs.
  - Cons: Harder to scale across regions at single-digit ms globally without read replicas.
  - Sources: Postgres docs https://www.postgresql.org; many production case studies.
- ClickHouse (analytics, audits, feed aggregation)
  - Pros: columnar store, excellent for real‑time analytics, aggregates, long-term storage, and low cost for large-scale historical queries.
  - Cons: Not for transactional workloads; eventual eventual consistency pattern for near real-time ingestion.
  - Sources: ClickHouse docs https://clickhouse.com
- ScyllaDB / RocksDB
  - Pros: Scylla—Cassandra‑compatible distributed DB optimized for throughput and p99 latency. RocksDB—embedded LSM engine for local high throughput and storage-efficient indexing (useful for local shards).
  - Cons: More operational complexity than Postgres/Redis for smaller teams.
  - Sources: ScyllaDB https://www.scylladb.com, RocksDB https://rocksdb.org
- DynamoDB (serverless scale)
  - Pros: managed, scales massively, low operational overhead, global tables for multi‑region; good for write‑heavy patterns and high availability.
  - Cons: Access patterns must be shaped carefully (partition keys, GSIs); cost model can get complicated.
  - Sources: AWS DynamoDB docs https://aws.amazon.com/dynamodb/
- Tigris
  - Pros: modern managed backend offering fast storage + global access and snapshots (2024–2026 entrants focused on modern primitives).
  - Cons: Newer; evaluate maturity for production scale.
  - Sources: https://tigrisdata.com

Recommendation (feed architecture):
- Hybrid:
  - Posts: write to Postgres (durable) and asynchronously push to Redis sorted set(s) for global feed slices (precompute).
  - Hot reads: Redis sorted sets + caches per feed cursor for sub‑ms reads.
  - Analytics & long‑term analytics: ClickHouse.
  - For hyper‑scale serverless: DynamoDB + DAX or ScyllaDB if you need multi‑M OPS with low p99 latency.
- Sources for patterns: Redis docs, ClickHouse docs, DynamoDB docs, Postgres docs, ScyllaDB docs.

---

### C) Logging & pipeline (JSON + Markdown export)
Shortlist: pino, winston, bunyan for app logging; Vector, Fluent Bit, Logstash for pipelines; Loki/Elastic for storage/queries.

- pino
  - Pros: fastest JSON logger for Node.js, low overhead, streams to stdout, easy custom transports.
  - Cons: default JSON output needs processing for human readability.
  - Sources: https://www.pinojs.org and community benchmarks.
- Winston & Bunyan
  - Pros: flexible formatting, transport ecosystem.
  - Cons: winston is less performant vs pino for high throughput; bunyan older pattern.
  - Sources: winston/pino docs, community comparisons.
- Pipeline & Sinks
  - Vector (fast Rust), Fluent Bit (C), Logstash (Java), Fluentd
  - Loki (Grafana) for log indexing (metadata only), Elastic stack for full‑text indexing and search.
  - For this assignment: logs will be written locally to both JSON and Markdown files in real-time using a custom pino transport that writes `server.log.json` and `server.log.md`.
- Two concrete Markdown export approaches (required by task):
  1) Runtime Markdown Transport (pino custom transport)
     - Implementation: implement a pino transport that listens for specific log events, converts them to a Markdown template and writes to a file/S3 or pushes to an API.
     - Pros: Tight integration with app semantics; immediate Markdown logs. Low latency from emit → Markdown.
     - Cons: Adds app CPU overhead; must handle buffering and backpressure; harder to change template at runtime.
     - Effort: 2–4 days (dev + tests + integration).
  2) Post-processing Pipeline (Vector/Fluent Bit transform → Markdown sink)
     - Implementation: emit structured JSON logs to stdout; configure Vector to transform JSON into Markdown with a VRL template (Vector) or Lua filter (Fluent Bit) and send to sink (S3, Git repo, Slack webhook).
     - Pros: Offloads template work to pipeline, centralized config, no app overhead, easier to modify templates and add sinks.
     - Cons: Additional infra (Vector/Fluent Bit) to deploy; template complexity for complex logs.
     - Effort: 1–2 days to configure simple pipeline; 3–5 days for hardened, tested pipeline with retries and SLOs.
  - Additional idea: Use a “Markdown event index” in ClickHouse or S3 for human daily logs exported via pipeline.

---

### D) Testing & perf tools
- Unit/Integration: Vitest (fast, Vite-native), Jest (mature).
- E2E: Playwright (end-to-end browser tests, traces, videos).
- Load: k6 (realistic scripting, cloud & local), Autocannon (simple Node HTTP load), artillery (alternative).
- Profiling: Node built-in CPU profiler, clinicjs, flamegraphs.
- Sources: Vitest https://vitest.dev, Playwright https://playwright.dev, k6 https://k6.io, Autocannon https://github.com/mcollina/autocannon

---

## Why these winners (short rationale)
- Framework: **Fastify** — consistent high throughput, schema serialization, plugin pattern, good TypeScript ergonomics.
- Datastore: **Redis + Postgres + ClickHouse** — Redis for sub‑ms feed reads; Postgres for ACID writes and relational queries; ClickHouse for large-scale analytics. For extreme scale, DynamoDB or ScyllaDB are valid alternatives.
- Logging: **pino** — pino for fast structured JSON logging; implement a custom transport to write local JSON and Markdown files in real time.

Sources: (Representative)
- Fastify: https://fastify.dev
- TechEmpower: https://www.techempower.com/benchmarks/
- NearForm: https://nearform.com
- Redis: https://redis.io
- Postgres: https://www.postgresql.org
- ClickHouse: https://clickhouse.com
- pino: https://www.pinojs.org

---

## Refined Requirements

### Functional Requirements
1. User management: register, authenticate (JWT), profile.
2. Post creation: create posts (max 280 characters), reply, like. Posts are globally visible in the global feed.
3. Global feed: read paginated newest-first feed; cursor-based pagination (immutable cursor).
4. Likes & replies: idempotent operations, eventual consistency in feed counts.
5. Rate limiting: per-account write rate limits (e.g., 60 posts/min), per-IP rate limiting for API endpoints.

### Non-Functional Requirements (targets)
- Read RPS target (Phase 1 MVP): 10,000 requests/sec sustained reads.
- Write RPS target: 1,000 requests/sec sustained writes (scalable later).
- Latency targets:
  - Reads: P95 < 50 ms, P99 < 200 ms (app + cache).
  - Writes: P95 < 200 ms, P99 < 500 ms (includes write path + replication).
- Availability SLA: 99.95% (monthly) for read endpoints.
- Data retention:
  - Hot (Redis): last 90 days in memory (or tiers with Redis on Flash).
  - Cold/Archive: posts retained 3+ years in persistent storage and ClickHouse for analytics.
- Observability:
  - Traces: capture distributed traces using OpenTelemetry.
  - Metrics: Prometheus‑compatible metrics exported; key SLI/SLO tracking.
- Test coverage: unit 80%+; integration & e2e covering key flows; performance thresholds validated in CI.
- Security/compliance: SOC2 baseline, support for GDPR data deletion requests within 30 days.

Assumptions: RPS & latency targets depend on hardware and caching; validate with initial load tests (k6) and scale horizontally.

---

## Architecture (detailed)

### Logical components
- API layer: Fastify-based HTTP servers (Node.js 20+), TypeScript.
- Auth service: JWT/OIDC provider (Auth0/Keycloak/or custom), token introspection.
- Storage:
  - Postgres (primary durable store).
  - Redis cluster (hot feed sorted sets).
  - ClickHouse (analytics/aggregates).
- Stream/worker: Kafka or Redis streams for feed propagation & background tasks.
- Observability: pino → stdout → local pino transport → `server.log.json` & `server.log.md`; OpenTelemetry for traces.
- Load balancing & infra: Dockerized services with a simple deployment strategy for local and production use.

### Data model (suggested tables / keys)
- users (Postgres)
  - id (uuid, PK), username (unique, indexed), display_name, email, created_at, bio.
  - Indexes: username (unique), created_at for sensible queries.
- posts (Postgres)
  - id (bigserial/uuid, PK), user_id (FK), content (text), created_at (timestamp with timezone), reply_to (nullable fk to posts.id), metadata (jsonb).
  - Indexes: created_at DESC (for archival), reply_to, user_id.
- likes (Postgres)
  - id, user_id, post_id, created_at. (Consider using separate "likes_count" in posts with eventual consistency)
- For Redis (hot feed):
  - Sorted set `global:feed` with score = epoch_ms (or epoch seconds + tiebreaker) and member = `post:{id}`; store post JSON in Redis Hash or RedisJSON at `post:{id}`.
  - Use per-user feed caches (if needed) `user:{id}:feed` (if implementing personalized feed later).
- ClickHouse:
  - posts_analytics table: store denormalized events: post_id, user_id, created_at, platform, region, embed info.

### API endpoints (core)
- POST /v1/auth/register -> {username, email, password} => 201 {user}
- POST /v1/auth/login -> {username, password} => 200 {access_token}
- POST /v1/posts -> {content, reply_to?} => 201 {post}
  - On success: write to Postgres, push to Redis sorted sets, push event to stream
- GET /v1/feed?cursor={cursor}&limit={n} => 200 {items[], next_cursor}
  - Cursor: base64 encoded {score,last_id} or simply the last seen timestamp + tie-breaker id; use sorted set range ZREVRANGEBYSCORE with ZSCAN in Redis.
- GET /v1/posts/{id}
- POST /v1/posts/{id}/like
- GET /v1/health (liveness/readiness)
- GET /v1/metrics (Prometheus metrics)
- POST /v1/debug/logs/export (admin; optional): request Markdown extracts for a timeframe.

Request/Response serialization: JSON schema using Fastify's schema validations (AJV). Use binary-safe transports for heavy payloads (images stored separately in object store).

### Data flows
1. Write (create post): Client -> API -> validate -> write Postgres -> emit to stream (Kafka/Redis stream) -> stream worker composes post JSON and pushes into Redis `global:feed` sorted set; worker also inserts into ClickHouse (for analytics).
2. Read (get feed): Client -> API -> read from Redis sorted set -> fetch post payloads from Redis or Postgres as fallback -> return JSON.
3. Consistency: If cache miss in Redis, fallback to Postgres and warm cache asynchronously.

### Caching strategy
- Redis as LRU/TTL for top N entries and per‑request caching. Use a small TTL for per-request caching and update sorted sets on writes.
- Use a layered cache: in-process LRU for tiny hot items + Redis for cluster-wide hot feed.

### Pagination strategy (cursor-based)
- Cursor shape: base64({last_score, last_post_id}). Implementation:
  - For reverse chronological: use ZREVRANGEBYSCORE with max=cursor_score-ε and limit N. When multiple posts share same score, use pair (score, post_id) lexicographic tie-breakers.
  - Return next_cursor if more results exist, null if done.

### Logging architecture & sample schema
- Application logs: structured JSON via pino with fields:
  - timestamp, level, service, env, trace_id, span_id, req_id, method, path, status, user_id, latency_ms, msg, err (if present), tags.
- Example JSON:
  {
    "ts":"2026-01-21T12:00:00Z",
    "level":"info",
    "service":"timeline-api",
    "env":"prod",
    "trace_id":"abc123",
    "req_id":"r-1",
    "method":"POST",
    "path":"/v1/posts",
    "status":201,
    "user_id":"user-123",
    "latency_ms":83,
    "msg":"post created",
    "post_id":"p-456"
  }
- Markdown export strategy:
  - Minimal template:
    ### Post Created (2026-01-21T12:00:00Z)
    - Service: `timeline-api`
    - User: `user-123`
    - Endpoint: `POST /v1/posts`
    - Status: `201`
    - Post ID: `p-456`
    - Latency: `83ms`
    - Message: `post created`
  - Implemented via (a) pino transport that marshals the above template, or (b) Vector transform which renders Markdown and sends to S3/Slack/Email.

---

## Security & Compliance notes
- Auth: Use OAuth2/OIDC + short-lived JWTs (rotate). Enforce refresh token rotation. Prefer an established provider (Auth0/Keycloak) for MVP.
- Rate limiting: token bucket per user per endpoint, 429 when exceeded. Use Redis for distributed counters (Leaky bucket/Sliding window).
- Input validation: always use schema validation (Fastify schemas).
- Data privacy: support GDPR deletion requests; store PII encrypted at rest; use logging redaction (Vector/pipeline).
- Secrets: use vault or cloud secret manager (AWS Secrets Manager).
- Transport: TLS everywhere; HSTS on frontends.
- Penetration testing and dependency scanning in CI (Snyk/OSS scanning).
- Compliance: design for SOC2 readiness (audit logs, access controls).

---

## Observability: metrics, tracing, alerting
- Traces: instrument with OpenTelemetry (Node SDK); propagate trace IDs in logs and HTTP headers.
- Metrics: Prometheus format via Fastify exporter; expose request latency histograms, request rate, error rate, Redis hit ratio, Postgres replication lag.
- Dashboards: Grafana dashboards for key metrics: RPS, latency histograms, error rate, p99 latencies, Redis memory, Postgres connections.
- Alerting: SLO-driven alerts (error budget burn, P99 > threshold), use Prometheus Alertmanager / Grafana Alerts.
- Logging pipeline: pino -> stdout -> local pino transport -> `server.log.json` & `server.log.md` files.

---

## Testing Strategy
- Unit: Vitest for Node/TypeScript (fast watchers), aim for 80%+ critical components.
- Integration: run against test Postgres + Redis docker compose in CI (Vitest + testcontainers).
- E2E: Playwright for UI + API flows, include trace artifacts and videos on failure.
- Load: k6 for realistic scenarios (global arrival patterns), Autocannon for micro-benchmarks (single endpoint throughput).
- Scenarios:
  - Read-heavy: 95% reads, 5% writes; verify P95/P99 targets under scale.
  - Write spikes: simulate posting spikes and ensure durability and backpressure behavior.
  - Soak tests: run 6–24 hours to validate resource leaks.
- CI: include perf gate (smoke) on PRs (e.g., local Autocannon quick check) and run nightly/regression k6 suites.

---

## Task Breakdown & Estimates

Estimates assume 2–3 engineers full-time. Estimates are rough; adjust per team.

Phase 1 — MVP (4–6 weeks)
1. Project scaffolding (Fastify + TypeScript) — 2–3 days
2. Auth & user CRUD (Postgres) — 3–5 days
3. Post creation + Postgres writes — 3–5 days
4. Redis hot feed write path + worker (basic) — 4–6 days
5. GET /v1/feed (cursor-based) + unit tests — 3–4 days
6. CI, lint, tests (Vitest), basic Playwright smoke E2E — 3–5 days
7. Basic observability: pino + metrics + OpenTelemetry basic traces — 3 days
8. Basic deployment (Docker Compose / Docker) + docs — 2–4 days

Phase 2 — Performance & Observability (4–8 weeks)
1. Local pino transport writing `server.log.json` & `server.log.md` + tests — 2–5 days
2. k6 tests, load harness, run & tune autoscaling scripts — 4–7 days
3. Redis cluster + Postgres scaling (replicas, partitioning) — 5–10 days
4. Performance optimizations (serialization, DB indices, caching) — 5–10 days
5. Implement Markdown log export pipeline (local in-repo) — 2–5 days

Phase 3 — Hardening & Tests (3–6 weeks)
1. Security hardening (rate limiting, OWASP, secrets management) — 4–7 days
2. SLOs/SLA dashboard creation and alerting rules — 2–4 days
3. Data retention & backup/restore testing — 3–5 days
4. Compliance tasks (GDPR deletion flow, audit logs) — 5–8 days
5. Full e2e + long running tests / chaos testing — 4–8 days

---

## Appendix

### Useful commands & notes
- Run local Postgres + Redis:
  - docker compose up -d postgres redis
- Example curl requests:
  - POST create post:
    curl -X POST https://api.example.com/v1/posts -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{"content":"Hello world"}'
  - GET feed:
    curl 'https://api.example.com/v1/feed?limit=20'
- Markdown log template (example):
  - ### [INFO] Post created — 2026-01-21T12:00:00Z  
    - Service: timeline-api  
    - User: user-123  
    - Post: p-456  
    - Latency: 83ms

### Environment & config recommendations
- Node.js: v20.x LTS or newer (LTS at time of deployment).
- TypeScript: strict mode enabled
- Deploy: Docker and docker compose for local + production container images.
- Redis: cluster mode with persistence (AOF or RDB); evaluate Redis on Flash or multi‑tier for large datasets.
- Postgres: managed or self-hosted with replica-based read scaling and PITR backups.
- Observability: Prometheus + Grafana + local file logs, OpenTelemetry collector (optional).

### Caveats & validation path
- Many performance claims depend on workload & infra; benchmark with realistic data and traffic shape using k6.
- For Markdown logs: since this assignment requires local files, the pino custom transport must handle buffering and rotation.
- For higher scale or global low-latency requirements, consider moving to multi-region data stores or serverless primitives.

### Representative links (sources cited)
- Fastify: https://fastify.dev  
- TechEmpower: https://www.techempower.com/benchmarks/  
- NearForm: https://nearform.com  
- Express: https://expressjs.com  
- Redis: https://redis.io  
- Postgres: https://www.postgresql.org  
- ClickHouse: https://clickhouse.com  
- ScyllaDB: https://www.scylladb.com  
- RocksDB: https://rocksdb.org  
- DynamoDB: https://aws.amazon.com/dynamodb/  
- pino: https://www.pinojs.org  
- Vector: https://vector.dev  
- Fluent Bit: https://fluentbit.io  
- Loki: https://grafana.com/oss/loki/  
- k6: https://k6.io  
- Autocannon: https://github.com/mcollina/autocannon  
- Vitest: https://vitest.dev  
- Playwright: https://playwright.dev  
- OpenTelemetry: https://opentelemetry.io

---

End of report.

Notes for commit: include header indicating the stack (Fastify + TypeScript + Postgres + Redis) and the logging requirement (custom pino transport that writes `server.log.json` and `server.log.md` locally).