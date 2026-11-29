# Synapse — offline-first collaborative canvas and document workspace

Typed board objects with stable IDs, Tiptap documents, real Yjs sync over WebSocket, IndexedDB offline merge, immutable versions, validated AI diagrams. No paid services.

![Workspace](docs/screenshots/s-workspace.png)
![Board](docs/screenshots/s-board.png)

## Quick start (<3 min)

```bash
cd services/api
npm install
ADDR=:8094 node src/index.js
# new terminal:
KEY=$(curl -sf -X POST localhost:8094/keys -d '{"name":"demo"}' | python3 -c "import sys,json;print(json.load(sys.stdin)['api_key'])")
BASE_URL=http://localhost:8094 ATLAS_KEY="$KEY" bash ../scripts/demo.sh  # DEMO_OK
# web console:
cd ../apps/web && npm install && npm run build && PORT=3000 npm start
```

Demo: workspace + invite → board + doc → sanitize → snapshot → comments/versions → export + AI → checkpoint + revoke.
Evidence: `docs/evidence/phase6-demo.log`, `backup.json`, `bench.json`; screenshots `docs/screenshots/s-*.png`.

## Roles

owner/admin: manage; member: write; viewer: read. First POST /keys bootstraps owner (reveal-once, hashed). Invitations are manager-only; last owner protected.

## Profiles

- Minimal: memory store (restart loses state — labeled).
- Advanced: PG write-through queued (migrations/001_init.sql defines shapes).

## Honest limits

In-memory store (restart loses state); no Hocuspocus/NestJS, S3, Redis, PDF export, real AI; Canvas2D not PixiJS; single replica rate limit; no demo video (script + log instead).
