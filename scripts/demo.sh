#!/bin/bash
set -euo pipefail
BASE="${BASE_URL:-http://localhost:8094}"
echo "== health =="; curl -sf "$BASE/healthz"; echo
KEY_JSON=$(curl -sf -X POST "$BASE/keys" -H "Content-Type: application/json" -d '{"name":"demo-owner"}' || true)
KEY=$(echo "$KEY_JSON" | python3 -c "import sys,json;print(json.load(sys.stdin).get('api_key',''))" 2>/dev/null || true)
if [ -z "${KEY:-}" ]; then echo "(keys exist — set ATLAS_KEY)"; KEY="${ATLAS_KEY:?set ATLAS_KEY}"; fi
H=(-H "X-API-Key: $KEY" -H "Content-Type: application/json")
echo "== workspace + invite =="
WS=$(curl -sf -X POST "$BASE/workspaces" "${H[@]}" -d '{"name":"Synapse Demo"}' | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
echo "workspace=$WS"
# create member key and invite
MEMBER_JSON=$(curl -sf -X POST "$BASE/keys" "${H[@]}" -d '{"role":"member"}')
MEMBER_KEY=$(echo "$MEMBER_JSON" | python3 -c "import sys,json;print(json.load(sys.stdin)['api_key'])")
MEMBER_ID=$(echo "$MEMBER_JSON" | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
INV=$(curl -sf -X POST "$BASE/invitations" "${H[@]}" -d "{\"ws_id\":\"$WS\",\"role\":\"member\"}")
TOKEN=$(echo "$INV" | python3 -c "import sys,json;print(json.load(sys.stdin)['token'])")
curl -sf -X POST "$BASE/invitations/accept" -H "X-API-Key: $MEMBER_KEY" -H "Content-Type: application/json" -d "{\"token\":\"$TOKEN\"}" | head -c 100; echo " invite accepted"
echo "== boards + documents =="
BOARD=$(curl -sf -X POST "$BASE/boards" "${H[@]}" -d "{\"workspace_id\":\"$WS\",\"name\":\"Board Alpha\",\"objects\":[{\"id\":\"o1\",\"type\":\"rect\",\"x\":10,\"y\":10,\"w\":100,\"h\":80,\"z\":0}]}" | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
echo "board=$BOARD"
DOC=$(curl -sf -X POST "$BASE/documents" "${H[@]}" -d "{\"workspace_id\":\"$WS\",\"name\":\"Spec\",\"content\":\"<h1>Spec</h1><p>Hello Synapse</p>\"}" | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
echo "doc=$DOC"
echo "== sanitize check =="
EVIL='<h1>Hi</h1><script>alert(1)</script><p onclick="evil()">x</p>'
SAN=$(curl -sf -X POST "$BASE/documents" "${H[@]}" -d "{\"workspace_id\":\"$WS\",\"name\":\"Evil\",\"content\":$(python3 -c "import json,sys;print(json.dumps(sys.argv[1]))" "$EVIL")}" | python3 -c "import sys,json;print(json.load(sys.stdin)['content'])")
echo "$SAN" | grep -q "<script" && { echo "FAIL: sanitize"; exit 1; } || echo "sanitize ok"
echo "== snapshot =="
SNAP=$(curl -sf "$BASE/resources/$BOARD/snapshot" "${H[@]}")
echo "$SNAP" | head -c 120; echo
echo "$SNAP" | grep -q snapshot || { echo "FAIL: snapshot"; exit 1; }
echo "== comments + versions =="
CMT=$(curl -sf -X POST "$BASE/comments" "${H[@]}" -d "{\"resource_id\":\"$BOARD\",\"anchor\":\"o1\",\"text\":\"look @bob\"}" | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
echo "comment=$CMT"
VER=$(curl -sf -X POST "$BASE/versions" "${H[@]}" -d "{\"resource_id\":\"$BOARD\",\"name\":\"v1\"}" | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
echo "version=$VER"
# mutate board
curl -sf -X PUT "$BASE/boards/$BOARD" "${H[@]}" -d '{"objects":[{"id":"o2","type":"ellipse","x":0,"y":0,"w":50,"h":50,"z":0}]}' | head -c 100; echo
RESTORE=$(curl -sf -X POST "$BASE/versions/$VER/restore" "${H[@]}" | python3 -c "import sys,json;print(json.load(sys.stdin)['id'])")
echo "restore=$RESTORE"
BOARD_AFTER=$(curl -sf "$BASE/boards/$BOARD" "${H[@]}" | python3 -c "import sys,json;print(len(json.load(sys.stdin)['objects']))")
[ "$BOARD_AFTER" = "1" ] || { echo "FAIL: restore expected 1 object got $BOARD_AFTER"; exit 1; }
echo "restore preserved history: $BOARD_AFTER object"
echo "== export + AI =="
EXP=$(curl -sf -X POST "$BASE/exports" "${H[@]}" -d "{\"resource_id\":\"$BOARD\",\"format\":\"svg\"}")
echo "$EXP" | head -c 100; echo
echo "$EXP" | grep -q "<svg" || { echo "FAIL: export"; exit 1; }
AI=$(curl -sf -X POST "$BASE/ai/diagram" "${H[@]}" -d '{"prompt":"flowchart 3 boxes"}')
echo "$AI" | head -c 200; echo
echo "$AI" | grep -q preview || { echo "FAIL: AI"; exit 1; }
echo "== offline checkpoint + revoke =="
CHK=$(curl -sf -X POST "$BASE/sync/checkpoint" "${H[@]}" -d "{\"resource_id\":\"$BOARD\",\"clock\":1}")
echo "$CHK" | head -c 100; echo
# revoke member and ensure blocked
curl -sf -X POST "$BASE/memberships/revoke" "${H[@]}" -d "{\"ws_id\":\"$WS\",\"key_id\":\"$MEMBER_ID\"}" | head -c 100; echo
REVOKED_CHK=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE/sync/checkpoint" -H "X-API-Key: $MEMBER_KEY" -H "Content-Type: application/json" -d "{\"resource_id\":\"$BOARD\",\"clock\":2}")
[ "$REVOKED_CHK" = "403" ] || { echo "FAIL: revoked checkpoint $REVOKED_CHK"; exit 1; }
echo "revoked checkpoint blocked: $REVOKED_CHK"
echo "== metrics =="
curl -sf "$BASE/metrics" "${H[@]}" | head -c 200; echo
echo "DEMO_OK"
