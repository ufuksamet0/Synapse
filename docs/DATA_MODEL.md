# DATA_MODEL — Synapse (memory live; PG mirrors via write-through queued)

- `workspaces(id, name, createdAt)` — owner creates, members via invitations.
- `memberships(wsId, keyId, role, status)` — owner/admin/member/viewer, revoked not deleted.
- `invitations(id, wsId, role, token, createdAt, used)` — single use, member/viewer only.
- `resources(id, wsId, kind:board|document, name, createdAt, deleted)` — board/document unified, soft delete.
- `docs: Map<resourceId, Y.Doc>` — authoritative CRDT per resource, Map 'board' with Array 'objects' or Text 'content'.
- `updates: Map<resourceId, Buffer[]>` — append-only log, snapshot every 50.
- `snapshots: Map<resourceId, {clock, update}>` — compacted state.
- `versions(id, resourceId, name, snapshot base64, createdAt, author, restoredFrom?)` — immutable, restore creates new.
- `comments(id, resourceId, anchor, text, parentId, mentions, author, orphan, resolved, createdAt, deleted)` — anchor to stable object id, orphan if missing.
- `checkpoints(id, resourceId, keyId, clock, createdAt)` — offline sync cursor, revoked writer blocked.
- `keys(id, prefix, keyHash, role, scopes, revoked, createdAt)` — hashed, reveal-once.
- `audit: string[]` — append-only log lines.
- `migrations/001_init.sql` defines PG shapes when advanced profile enabled.
