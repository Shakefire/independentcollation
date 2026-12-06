# Architecture

Three applications use one Hono API on Cloudflare Workers.

```text
Field mobile (Flutter) ----\
Super Admin (Next.js) -------> Hono API /api/v1 ---> D1 (auth, geography, parties, elections, results, evidence, …)
Public website (Next.js) ---/                    \-> R2 EVIDENCE_BUCKET (party logos + submission evidence)
```

- The mobile app is for election officers. Phase 1 signs them in and prepares SQLite plus secure session storage.
- Super Admin is a separate Next.js application for central administration. Its server stores the API session in httpOnly cookies and calls the API with a bearer token. The browser does not receive the token.
- The public website is a separate Next.js application. Its pages do not require a session and do not expose administration.
- D1 holds accounts, sessions, geography, political parties, elections/contests, exports, and audit events.
- R2 is bound as `EVIDENCE_BUCKET`. Party logos use `party-logos/` (Worker put). Submission evidence uses `evidence/` with **client→R2 presigned uploads**; the Worker is control plane + async verification only (bucket is not public).
- Evidence verification uses Cloudflare Queues (`EVIDENCE_VERIFY_QUEUE`) when configured.
- Shared request and response shapes live in `packages/api-contracts`. The Flutter app mirrors those shapes in Dart because it cannot import the TypeScript package.

There is one API, one database, R2, and (for evidence) a verification queue — no extra microservices.

Modules under `backend/src/modules/` include `auth`, `geography`, `parties`, `elections`, `results`, `evidence`, `user-exports`, `users` (admin CRUD + export queries), and `audit`.
