# Release v0.6.0 — Synapse (2026-11-30)

Offline-first collaborative canvas + document workspace: workspaces, boards, docs, Yjs sync, comments, versions, exports, AI diagrams. Node + Express + Yjs + Next.js + Canvas2D.

## Verify

- `cd services/api && npm test` → 13 tests green (health, workspaces, boards/docs sanitize, Yjs converge, revoke, comments/versions, export/AI, permissions matrix, offline merge, checkpoint revoke, awareness, sanitization).
- `BASE_URL=… ATLAS_KEY=… bash scripts/demo.sh` → `DEMO_OK` (sanitize ok, snapshot, comments, versions, export, AI, checkpoint, revoke blocked).
- `scripts/bench.js` → board PUT p50 1.78 ms, snapshot p50 1.68 ms, Yjs 1000 inserts 7.67 ms.
- `scripts/backup.sh` → 1 ws, 4 resources, 2 versions, snapshot bytes 176, `BACKUP_OK`.
- Web: `tsc --noEmit` clean, `next build` ok, 5 real screenshots, a11y 0 issues (except chart vendor table documented).
- WS: real Yjs over ws, auth via ?key=, write check per update.

## Deploy

Minimal: `cd services/api && npm install && ADDR=:8094 node src/index.js` (memory). Advanced: `DATABASE_URL=…` (PG, not yet wired in this slice — memory authoritative, PG queued). Compose: `infra/docker-compose.yml` (api + web).

## Honest limits

In-memory store (restart loses state — labeled, PG queued); no Hocuspocus/NestJS, S3, Redis, PDF export, real AI; Canvas2D not PixiJS; single replica rate limit; no demo video (script + log instead).

## Case study / resume

Problem: teams need offline-first collaboration without vendor lock. Architecture: Node modular monolith, Yjs CRDT per resource, WS sync with auth, sanitization, snapshots. Tradeoffs: Yjs over OT (convergence), Canvas2D over PixiJS (portability), in-memory over PG (speed now, durability queued). Results: measured above. Limits as stated.
Resume bullet: "Built offline-first collaborative workspace (Node + Yjs + Next.js): CRDT boards/docs, WS sync with permission checks, sanitization, versioning with restore, 13-test suite (Yjs convergence + revoke), 1.7ms API p50."
