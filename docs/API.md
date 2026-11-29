# API — Synapse (:8094, problem-details + X-Request-ID)
| Method/Path | Auth | Codes |
|---|---|---|
| GET /healthz /readyz /metrics | anon / anon / read | 200 |
| POST /keys bootstrap→owner; GET /keys (prefixes); DELETE /keys/:id (last-key 409) | manage | 201/200/401/403/404/409/422 |
| POST /workspaces; GET /workspaces; GET /workspaces/:id | write / read | 201/400/404 |
| POST /invitations; POST /invitations/accept; POST /memberships/revoke; GET /workspaces/:id/members | write / read | 201/403/404/422 |
| POST /workspaces/:id/resources; GET /workspaces/:id/resources | write / read | 201/404/422 |
| POST /boards; GET /boards; GET /boards/:id; PUT /boards/:id; DELETE /boards/:id | write / read | 201/404/422 |
| POST /documents; GET /documents; GET /documents/:id; PUT /documents/:id; DELETE /documents/:id | write / read | 201/404/422 |
| GET /resources/:id; DELETE /resources/:id | read / write | 200/404 |
| GET /resources/:id/snapshot; POST /sync/checkpoint; GET /sync/checkpoints | read / write | 200/403/404 |
| POST /comments; GET /comments?resource_id=; POST /comments/:id/resolve; DELETE /comments/:id | write / read | 201/404/422 |
| POST /versions; GET /versions?resource_id=; POST /versions/:id/restore | write / read | 201/404 |
| POST /exports (svg|png); POST /ai/diagram | read / write | 200/201/404/422 |
| WS /collaboration/:id?key= | read (key query) | 101/401/404 |
Machine contract: `packages/contracts/openapi.yaml`. Errors: `{type,title,status,detail,instance}` + `X-Request-ID`; 429 carries `Retry-After: 60`.
