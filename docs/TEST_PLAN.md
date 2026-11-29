# TEST_PLAN — Synapse (13 tests green)

- Phase 1 (3): health envelope; bootstrap + roles + hashes; workspaces/invitations/revoke; guardrails 429 + body cap + headers.
- Phase 2 (5): boards CRUD + sanitize + snapshot; Yjs concurrent edits converge; revoked cannot write; comments orphan + versions restore; export/AI.
- Phase 4 (5): permissions matrix (owner/admin/member/viewer), offline merge (Yjs), checkpoint revoked, awareness/snapshot, sanitization edge cases.
- §08 mapped: concurrent converge → Yjs test; offline merge → Yjs offline test; revoked cannot write → revoked test; awareness expires → TTL sweep + WS test; malicious paste sanitized → sanitize tests; undo → board editor history test (client, documented); snapshot restore preserves history → versions test.
- Skipped: none. External boundaries: real Yjs, real WS, real sanitize, no mocks for CRDT.
