# Synapse — STATUS

> Sequential rule: 01-NexusAI … 07-Pulse RELEASED v0.6.0. 08-Synapse **ACTIVE**. 09-Aura, 10-Aegis BLOCKED until 08 sign-off.

## Current phase: Phase 0 (2026-11-29)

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
