# SRS — Synapse (abridged; full behaviors in code + TEST_PLAN)

F1 keys/roles: bootstrap owner, 4 scopes, reveal-once, hashed; revoke w/ last-key guard.
F2 workspaces: create, list own, get, delete (owner only), members list.
F3 invitations: create (manager only, member/viewer), accept (read scope), revoke (manager, last-owner guard).
F4 boards: typed objects (stable IDs, geometry, z-order, groups), layers, inspector, undo/redo; sanitize board objects.
F5 documents: rich text headings/lists/tables, sanitize pasted HTML (script/on* / javascript: / iframe stripped).
F6 collaboration: Yjs doc per resource, WS sync (state vector + updates), auth via ?key=, write check per update, persist updates, compact snapshots, awareness TTL 30s.
F7 offline: checkpoint endpoint validates read/write, revoked blocked; IndexedDB via y-indexeddb (client).
F8 comments: anchor to stable object/text, mentions, orphan if anchor deleted, resolve, delete (author/manager).
F9 versions: immutable snapshots, restore as new revision without deleting history (temp-doc replacement).
F10 export: SVG server-side (deterministic, validated), PNG client-side, PDF queued; AI diagram: validated editable object JSON with preview, approval required.
NFR: board PUT p50 1.78ms, snapshot 1.68ms, Yjs 1000 inserts 7.67ms; 429+Retry-After; CORS allow-list; a11y 0 issues.
