#!/bin/bash
set -euo pipefail
BASE="${BASE_URL:-http://localhost:8094}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${OUT:-$ROOT/docs/evidence/backup.json}"
export OUT
KEY="${ATLAS_KEY:-}"
if [ -z "$KEY" ]; then echo "ATLAS_KEY required"; exit 1; fi
echo "== backup: dumping resources via API =="
mkdir -p "$(dirname "$OUT")"
curl -sf "$BASE/workspaces" -H "X-API-Key: $KEY" > /tmp/ws.json
WS=$(python3 -c "import json;print(json.load(open('/tmp/ws.json'))['data'][0]['id'])" 2>/dev/null || echo "")
if [ -z "$WS" ]; then echo "no workspace"; exit 1; fi
curl -sf "$BASE/workspaces/$WS/resources" -H "X-API-Key: $KEY" > /tmp/res.json
RID=$(python3 -c "import json;print(json.load(open('/tmp/res.json'))['data'][0]['id'])" 2>/dev/null || echo "")
curl -sf "$BASE/versions?resource_id=$RID" -H "X-API-Key: $KEY" > /tmp/ver.json 2>/dev/null || echo '{"data":[]}' > /tmp/ver.json
python3 << 'PY'
import json, os
ws=json.load(open('/tmp/ws.json'))
res=json.load(open('/tmp/res.json'))
ver=json.load(open('/tmp/ver.json'))
bundle={"workspaces":ws, "resources":res, "versions":ver, "ts": __import__('datetime').datetime.utcnow().isoformat()}
out=os.environ["OUT"]
open(out,"w").write(json.dumps(bundle, indent=2))
print(f"backup: {len(ws['data'])} ws, {len(res['data'])} resources, {len(ver['data'])} versions")
PY
echo "backup: $OUT"
RES_ID=$(python3 -c "import json;print(json.load(open('/tmp/res.json'))['data'][0]['id'])")
curl -sf "$BASE/resources/$RES_ID/snapshot" -H "X-API-Key: $KEY" | python3 -c "import sys,json;print('snapshot ok, bytes',len(json.load(sys.stdin)['snapshot']))"
echo "BACKUP_OK"
