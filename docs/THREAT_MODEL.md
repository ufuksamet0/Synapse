# THREAT_MODEL — Synapse

| Area | Threat | Control |
|---|---|---|
| Identity | key theft, escalation | hashed reveal-once keys, workspace roles, server-side checks, audit |
| Room access | unauthorized join/sniff | key auth on WS (?key=), membership check per room, write-bit per message |
| Untrusted deltas | script/attribute injection | server-side delta sanitizer (allowlisted attrs, strip handlers/protocols) |
| Uploads/exports | path traversal, giant docs | path jail, size caps, bounded update log |
| Offline abuse | revoked user uploads backlog | checkpoint diffs against live ACL; revoked writes rejected, never merged |
| DoS | floods, huge docs | rate limit, body cap, max update size, snapshot compaction |
| Supply chain | dep confusion | pinned package-lock |
| Presence | impersonation | presence keyed by authenticated key id, TTL expiry |

No compliance claims. Retention: resources soft-deleted (tombstones); journals append-only; versions immutable.
