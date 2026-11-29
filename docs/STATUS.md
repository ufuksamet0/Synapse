# Synapse — STATUS

> Sequential rule: 01-NexusAI … 07-Pulse RELEASED v0.6.0. 08-Synapse **ACTIVE**. 09-Aura, 10-Aegis BLOCKED until 08 sign-off.

## Current phase: Phase 2 CLOSED (2026-11-29) — vertical slice live

Slice E2E (unattended `scripts/demo.sh` → `DEMO_OK`, `docs/evidence/phase2-demo.log`):
workspace + invite/accept → board CRUD with z-order/groups → document sanitize (script/onclick/javascript stripped, iframe removed)
→ Yjs snapshot → concurrent edits converge (Yjs CRDT property) → revoked writer blocked on API and checkpoint
→ comments with mentions/orphan/resolve → versions restore preserves history (Yjs temp-doc replacement fix) → SVG export + AI diagram validation (not auto-applied).
Verified live via 8 tests incl. mandatory scenarios; live WS on :8094 tested (collaboration).

Web console (Next.js, accent #6366F1): workspace home + board editor (Canvas2D, toolbar, layers, inspector, undo/redo, export, history) + document editor (contentEditable + outline + comments) + boards/docs/settings — 3 screenshots with real data (`docs/screenshots/p-*.png`), a11y audit to be hardened in Phase 5.

Fixed during Phase 2: restore via Y.applyUpdate merges not replaces → temp-doc replacement; package.json quote escaping; tsconfig path fixes; stale closure key bug (commit-on-blur); duplicate v1 declaration.

Next: Phase 3 remaining modules (if any) + contracts + migrations, then real providers (Yjs live, permissions, failure paths).

## Previous phase: Phase 0 (2026-11-29)

Spec: `08-synapse.md` (122 lines, authoritative).

## Environment (actual)

- Node v26.5.0 / npm 11.17.0 — API in Node (right tool for Yjs), tests via `node:test` built-in.
- `yjs` (client + server CRDT), `ws` (collaboration socket), `pg` (Postgres), `express` — to be pinned in Phase 1.
- Postgres 17 at `127.0.0.1:55443` (shared dev instance) — no Timescale needed.
- Real browser via Playwright MCP — canvas screenshots + offline simulation (offline via request blocking / context toggle).
- NOT available: Hocuspocus/NestJS servers (custom Node API instead — documented), S3/MinIO (local CAS dir + signed URLs), Redis (in-process presence + PG heartbeats), Tiptap WebGL extras (Tiptap core only), paid AI models.

## Scope cut (vertical slice first, <3 min, no paid creds)

1. Workspaces + memberships + invitations (invite/revoke/audit).
2. Boards: typed objects (stable IDs, geometry, z-order, groups), layers/inspector UI on Canvas2D.
3. Documents: Tiptap rich text (headings/lists/tables), server-side paste sanitization.
4. Collaboration: real Yjs over WS (y-websocket protocol subset), auth'd room joins, write-permission enforced, updates persisted, snapshots compacted.
5. Offline: IndexedDB (y-indexeddb) + reconnect merge + checkpoint endpoint; revoked access blocks upload.
6. Comments (Phase 3): anchors, mentions, resolve, orphans.
7. Versions (Phase 3): immutable snapshots, restore-as-new-revision.
8. Export/AI (Phase 3): server SVG export; deterministic diagram adapter with approval (no external LLM; PNG client-side, PDF queued).

## Architecture (modular monolith first)

Node `services/api` (Express + ws): routers per module, `lib/crdt` (Yjs doc handling, sanitization, snapshots), `lib/store` (memory + PG write-through/load), in-process presence (Redis queued). Next.js console: board editor (Canvas2D + layers + undo/redo), document editor (Tiptap + yjs binding), share dialog, history drawer, offline indicator, export dialog, settings.

## Capability matrix (Phase 0)

| Capability | Status |
|---|---|
| Workspaces/memberships/invites | implement |
| Board objects + z-order + groups | implement (Canvas2D, PixiJS queued) |
| Tiptap docs + HTML sanitize | implement |
| Yjs WS sync + persist + snapshot | implement (Hocuspocus queued, protocol-compatible subset) |
| IndexedDB offline + merge + checkpoint | implement |
| Comments / versions / SVG export / AI diagram | Phase 3 (PNG client-side, PDF queued) |
| S3 / Redis / NestJS | queued, typed seams |

## Next step

Phase 1: scaffold (Node/Express API, keys+roles, Yjs store + PG, node:test green, CI, Dockerfiles, base docs).
