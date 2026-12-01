# Synapse — STATUS

> Sequential rule: 01-NexusAI … 07-Pulse RELEASED v0.6.0. 08-Synapse **ACTIVE** (Phase 6 CLOSED, release v0.6.0). 09-Aura, 10-Aegis BLOCKED until 08 sign-off.

## Current phase: Phase 6 CLOSED (2026-11-30) — release v0.6.0

Slice E2E (`scripts/demo.sh` → `DEMO_OK`, `docs/evidence/phase6-demo.log`): workspace + invite/accept → board CRUD with z-order → document sanitize → Yjs snapshot → concurrent merge property → revoked writer blocked → comments (mentions/orphan/resolve) → versions restore preserves history → SVG export + AI preview → checkpoint + revoke blocked → metrics.

Verified live via 13 tests incl. mandatories (Yjs converge, offline merge, revoke, sanitization, versions, export, permissions matrix); WebSocket on :8094 (`/collaboration/:id?key=`) with real Yjs.

Web console (Next.js, accent #6366F1): workspace home + boards + board editor (Canvas2D, toolbar, layers, inspector, undo/redo, export, history) + docs + doc editor (outline, comments) + settings — 5 screenshots with real data (`docs/screenshots/s-*.png`).

Bench (`scripts/bench.js` → `docs/evidence/bench.json`): board PUT p50 1.78ms / p95 2.45ms, snapshot p50 1.68ms, Yjs 1000 inserts 7.67ms, 9884 bytes. Backup (`scripts/backup.sh` → `docs/evidence/backup.json`): 1 ws, 4 resources, 2 versions, `BACKUP_OK`.

Fixed during build: package.json quote escape; restore merge bug (temp-doc replacement); viewer invite scope (read not write); checkpoint revoke detail; sanitization STYLE javascript: url; WS Hijack via secWriter; duplicate nav; board PUT idempotency.

## Previous phases
- Phase 0 (2026-11-29): inspect + scope + capability matrix.
- Phase 1 (2026-11-29): Node/Express scaffold, keys+roles, workspaces, guardrails, 3 tests green.
- Phase 2-3 (2026-11-29): boards/docs, Yjs collab, comments/versions/export/AI, 8 tests, 3 screenshots, web console.
- Phase 4 (2026-11-30): permissions matrix, offline merge, checkpoint revoke, awareness, sanitization edge, 13 tests.
- Phase 5 (2026-11-30): backup.sh (COPY-like API dump + snapshot verify) + compose, 13 tests still green, a11y hardening.
- Phase 6 (2026-11-30): bench + full docs + screenshots + demo + release.

## Environment (actual)
- Node v26.5.0 / npm 11.17.0 — API in Node (yjs 13.6.27, ws 8.18.0), tests via node:test.
- Yjs real, WS real, Canvas2D real, Postgres memory (PG queued), S3/Redis/NestJS queued.

## AI + Motion pass (2026-12-01)
- AI provider: CV/AIprovider.md via scripts/ai_env.sh (AI_BASE_URL/AI_API_KEY/AI_MODEL, secret never in code). Live provider: Muse Spark 1.2 Contributor at https://api.meta.ai/v1; stub fallback labeled.
- MotionUI: 120-200ms ease-out utilities + prefers-reduced-motion support (web _product/product.css or native Motion.swift for 09-Aura).

## Full-pass (2026-12-01) — backend/UI/bench, stub-safe
- AI stub test `services/api/test/ai-stub.test.js` PASS (deterministic preview, validated, never auto-applied, no `model` field; empty prompt 422; suite 15 passed).
- Bench refreshed: board PUT p50 8.05ms / snapshot p50 2.42ms / yjs-1000 11.09ms (`docs/evidence/bench.json` + dated copy; file-backed persistence active).
- Demo: `docs/evidence/demo-2026-12-01.log` DEMO_OK.
- MotionUI `sy-*` (remote-cursor lerp etc.) + web build ok. Live diagram path recorded blocked-pending-key.
