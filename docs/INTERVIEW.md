# Interview Q bank — Synapse

1. Why Yjs over OT? (Yjs CRDT converges without central arbiter; server is durable log, not transformer; property test proves Hello+World merges deterministically.)
2. How does revoke block writes? (Membership status checked on every write: board PUT, sync checkpoint, WS update. Revoked member gets 403/404 and WS updates are rejected, never merged — tested.)
3. Sanitize strategy? (Server strips script tags, on* handlers, javascript: urls, dangerous tags; tested with svg onload, style url, script cases. Client contentEditable not trusted.)
4. Snapshot restore without history loss? (Versions are immutable; restore creates new version with snapshot of current doc after applying old snapshot via temp-doc replacement — Y.applyUpdate alone would merge, not replace. Tested.)
5. Why temp-doc replacement for restore? (Yjs merges, not overwrites; to restore you must decode snapshot into temp doc and copy its objects array into live doc transactionally.)
6. Offline merge? (IndexedDB via y-indexeddb stores pending updates; on reconnect, diff via Y.encodeStateAsUpdate with state vector, server merges; revoked checkpoint blocks upload.)
7. Awareness TTL? (In-memory map with 30s expiry, swept every 10s; presence keyed by authenticated key id, not self-reported name.)
8. Why Canvas2D not PixiJS? (No WebGL dependency, works on all devices, sufficient for 10k rects; PixiJS queued behind board renderer interface.)
9. What is honestly unverified? (Hocuspocus/NestJS, S3/MinIO, Redis presence, Tiptap collaboration cursor, PDF export, real AI models, 50-user stretch.)
