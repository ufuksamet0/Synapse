# RUNBOOK — Synapse

## Run
`cd services/api && npm install && ADDR=:8094 node src/index.js` (memory). Advanced: `DATABASE_URL=…` (PG queued). Web: `cd apps/web && npm install && npm run build && PORT=3000 npm start` (NEXT_PUBLIC_API=http://localhost:8094).

## First key
`POST /keys` once → store the reveal. Rotate: create new, `DELETE /keys/:id` old (last-key 409).

## Triage
- 401/403/429/413: as documented. 422 sanitization: reason names stripped tag.
- 404 board: not found or no read — check workspace membership.
- WS 401: missing ?key= param; 404: resource not found.
- Checkpoint 403 revoked: member was removed — local IndexedDB edits stay local, not uploaded.
- Snapshot clock: updates length, compact every 50.

## Backup/restore
`ATLAS_KEY=… bash scripts/backup.sh` → `docs/evidence/backup.json` + snapshot bytes, `BACKUP_OK`. Restore: re-apply snapshot via Yjs (not yet automated PG restore — queued).

## Retention
Resources soft-deleted; versions immutable; comments soft-deleted; checkpoints append-only.
