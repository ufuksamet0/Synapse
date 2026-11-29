# ARCHITECTURE — Synapse
```mermaid
flowchart LR
  UI[Next.js: canvas + Tiptap + yjs] --> API[Node Express :8094]
  UI <--y-websocket--> WS[collab socket: sync + awareness]
  WS --> YJS[Y.Doc per resource: Map/Text/Array]
  YJS --> PER[append updates + compact snapshots → PG]
  API --> MEM[(memory live)] -.-> PG[(Postgres advanced)]
  UI --> IDB[(IndexedDB offline)]
  IDB -->|reconnect| WS
```
Trust: internet → API (keys/scopes, rate limit, body cap) → room join (membership + write check) → Yjs updates (server applies to authoritative doc, sanitizes text deltas, persists) → PG. Pasted HTML never touches the doc unsanitized; revoked writers are rejected mid-session.
Tradeoffs: custom y-websocket-protocol server vs Hocuspocus (no extra infra, protocol-compatible reads); Canvas2D vs PixiJS (no WebGL dependency); in-process presence vs Redis (single node); local CAS vs S3 (filesystem + signed URLs).
Convergence: Yjs CRDT — concurrent edits merge deterministically; server is the durable log, not the arbiter.
