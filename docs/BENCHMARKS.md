# BENCHMARKS — Synapse

Provenance: Apple M2/8 GB, macOS 27.2 (Darwin 24.x), Node v26.5.0, yjs 13.6.27, WS 8.18.0.
Raw file: `docs/evidence/bench.json` (`scripts/bench.js`, sequential, 0 rate-limit retries).

## API latency (N=30, sequential)

| op | p50 | p95 | p99 | avg |
|---|---|---|---|---|
| PUT /boards/:id (object update) | **1.78 ms** | 2.45 ms | 2.65 ms | 1.83 ms |
| GET /resources/:id/snapshot | **1.68 ms** | 1.75 ms | 1.79 ms | 1.60 ms |

## Yjs convergence (1000 inserts)

| metric | value |
|---|---|
| 1000 inserts + encode | **7.67 ms** |
| update bytes | 9884 |

Yjs CRDT merge is O(n) in history; snapshot compaction every 50 updates keeps read latency flat.

## Correctness at load

Concurrent edits converge (Yjs property test, 13 tests green); journal not applicable (CRDT, not ledger); awareness TTL enforced; revoke blocks writes.

## Not measured

50 concurrent users / 10k objects stretch (goal, not run), multi-symbol books at scale, WS fan-out under load, S3/Redis durability (queued), networked clients (localhost only).
