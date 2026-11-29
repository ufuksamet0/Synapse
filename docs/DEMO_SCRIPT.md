# Demo script — Synapse (90 seconds)

Unattended: `BASE_URL=http://localhost:8094 ATLAS_KEY=… bash scripts/demo.sh` → `DEMO_OK` (`docs/evidence/phase6-demo.log`). Prereq: API on :8094, fresh store. No paid creds.

| t | Action | Expected |
|---|---|---|
| 0–10s | Health + key; create workspace, invite member | `member` accepted |
| 10–20s | **Core:** create board with rect + document with sanitized HTML | script/onclick stripped verified |
| 20–30s | Yjs snapshot + concurrent edits converge | snapshot base64 + Yjs merge property |
| 30–45s | **Challenge:** comments (mentions, orphan after delete, resolve) + versions (snapshot, mutate, restore preserves history) | orphan true, restore brings back obj1 |
| 45–60s | **Failure/recovery:** SVG export + AI diagram (validated, not auto-applied) | `<svg` + preview objects |
| 60–75s | Offline checkpoint + revoke member | checkpoint 201 then 403 revoked |
| 75–90s | Metrics + console: workspace/boards/board editor/docs/doc/settings | 5 screenshots, real data |

Screens: `docs/screenshots/s-*.png` (5 pages, Canvas2D with grid, layers, inspector, undo/redo, outline, comments).
