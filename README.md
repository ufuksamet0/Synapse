# Synapse — offline-first collaborative canvas and document workspace

Typed board objects with stable IDs, Tiptap documents, real Yjs sync over WebSocket, IndexedDB offline merge, immutable versions, validated AI diagrams. No paid services.

## Quick start

```bash
cd services/api
npm install
ADDR=:8094 node src/index.js
curl -s localhost:8094/healthz
npm test
```

First `POST /keys` bootstraps the owner (reveal-once). See `docs/STATUS.md` for scope and honest limits.
