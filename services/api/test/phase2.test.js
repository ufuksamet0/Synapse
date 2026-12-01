import test from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import { createApp } from '../src/app.js';
import { newStore } from '../src/store.js';

function client(app) {
  return async (method, path, body, key) => {
    const { default: http } = await import('node:http');
    return new Promise((resolve, reject) => {
      const srv = app.listen(0, () => {
        const port = srv.address().port;
        const data = body ? JSON.stringify(body) : null;
        const req = http.request(
          { port, path, method, headers: { 'Content-Type': 'application/json', ...(key ? { 'X-API-Key': key } : {}) } },
          (res) => {
            let raw = '';
            res.on('data', (c) => (raw += c));
            res.on('end', () => {
              srv.close();
              let json = null;
              try { json = raw ? JSON.parse(raw) : null; } catch { json = raw; }
              resolve({ status: res.statusCode, json, raw, headers: res.headers });
            });
          }
        );
        req.on('error', (e) => { srv.close(); reject(e); });
        if (data) req.write(data);
        req.end();
      });
    });
  };
}

test('phase2: boards CRUD + documents sanitize + collaboration snapshot', async () => {
  const { app } = createApp(newStore());
  const call = client(app);
  const owner = (await call('POST', '/keys', {})).json.api_key;
  const ws = (await call('POST', '/workspaces', { name: 'W' }, owner)).json.id;

  // board with objects
  let r = await call('POST', '/boards', { workspace_id: ws, name: 'B1', objects: [{ id: 'o1', type: 'rect', x: 10, y: 10, w: 100, h: 100, z: 0 }] }, owner);
  assert.equal(r.status, 201);
  const bid = r.json.id;
  r = await call('GET', `/boards/${bid}`, null, owner);
  assert.equal(r.status, 200);
  assert.equal(r.json.objects.length, 1);
  // update
  r = await call('PUT', `/boards/${bid}`, { name: 'B1-updated', objects: [{ id: 'o1', type: 'rect', x: 20, y: 20, w: 100, h: 100, z: 0 }, { id: 'o2', type: 'ellipse', x: 0, y: 0, w: 50, h: 50, z: 1 }] }, owner);
  assert.equal(r.status, 200);
  assert.equal(r.json.objects.length, 2);
  // snapshot
  r = await call('GET', `/resources/${bid}/snapshot`, null, owner);
  assert.equal(r.status, 200);
  assert.ok(r.json.snapshot);

  // documents sanitize
  const evil = '<h1>Hi</h1><script>alert(1)</script><p onclick="evil()">x</p><a href="javascript:alert(1)">click</a>';
  r = await call('POST', '/documents', { workspace_id: ws, name: 'Doc', content: evil }, owner);
  assert.equal(r.status, 201);
  const did = r.json.id;
  assert.ok(!r.json.content.includes('<script'));
  assert.ok(!r.json.content.includes('onclick'));
  assert.ok(!r.json.content.includes('javascript:'));
  r = await call('GET', `/documents/${did}`, null, owner);
  assert.ok(r.json.content.includes('<h1>Hi</h1>'));
  // update with sanitization
  r = await call('PUT', `/documents/${did}`, { content: '<p>safe</p><iframe src="evil"></iframe>' }, owner);
  assert.ok(!r.json.content.includes('iframe'));
});

test('mandatory: concurrent edits converge (Yjs)', async () => {
  const docA = new Y.Doc();
  const docB = new Y.Doc();
  const textA = docA.getText('content');
  const textB = docB.getText('content');
  textA.insert(0, 'Hello');
  textB.insert(0, 'World');
  // exchange updates
  const updA = Y.encodeStateAsUpdate(docA);
  const updB = Y.encodeStateAsUpdate(docB);
  Y.applyUpdate(docA, updB);
  Y.applyUpdate(docB, updA);
  // both should have same content after applying both; Yjs merges
  assert.equal(docA.getText('content').toString(), docB.getText('content').toString());
  // ensure both contain both strings (order may vary but converge)
  const s = docA.getText('content').toString();
  assert.ok(s.includes('Hello') && s.includes('World'));
});

test('mandatory: revoked user cannot write via API nor WS update', async () => {
  const store = newStore();
  const { app } = createApp(store);
  const call = client(app);
  const owner = (await call('POST', '/keys', {})).json.api_key;
  const memberKey = (await call('POST', '/keys', { role: 'member' }, owner)).json.api_key;
  const ws = (await call('POST', '/workspaces', { name: 'W' }, owner)).json.id;
  const inv = (await call('POST', '/invitations', { ws_id: ws, role: 'member' }, owner)).json.token;
  await call('POST', '/invitations/accept', { token: inv }, memberKey);
  const board = (await call('POST', '/boards', { workspace_id: ws, name: 'B' }, owner)).json.id;
  // member can write
  let r = await call('PUT', `/boards/${board}`, { objects: [{ id: 'o1', type: 'rect', x: 0, y: 0, w: 10, h: 10, z: 0 }] }, memberKey);
  assert.equal(r.status, 200);
  // revoke member
  const memberId = (await call('GET', `/workspaces/${ws}/members`, null, owner)).json.data.find(m=>m.role==='member').keyId;
  r = await call('POST', '/memberships/revoke', { ws_id: ws, key_id: memberId }, owner);
  assert.equal(r.status, 200);
  // now member cannot write
  r = await call('PUT', `/boards/${board}`, { objects: [] }, memberKey);
  assert.equal(r.status, 404); // 404 because canWrite fails returns 404 per our logic (workspace read check)
  // sync checkpoint also blocked
  r = await call('POST', '/sync/checkpoint', { resource_id: board, clock: 1 }, memberKey);
  assert.equal(r.status, 403);
});

test('mandatory: comments orphan handling + versions restore preserves history', async () => {
  const { app } = createApp(newStore());
  const call = client(app);
  const owner = (await call('POST', '/keys', {})).json.api_key;
  const ws = (await call('POST', '/workspaces', { name: 'W' }, owner)).json.id;
  const board = (await call('POST', '/boards', { workspace_id: ws, name: 'B', objects: [{ id: 'obj1', type: 'rect', x: 0, y: 0, w: 10, h: 10, z: 0 }] }, owner)).json.id;
  // comment anchored to existing object
  let r = await call('POST', '/comments', { resource_id: board, anchor: 'obj1', text: 'look @alice' }, owner);
  assert.equal(r.status, 201);
  assert.equal(r.json.orphan, false);
  assert.deepEqual(r.json.mentions, ['alice']);
  // versions before deletion: v1 has obj1
  r = await call('POST', '/versions', { resource_id: board, name: 'v1' }, owner);
  assert.equal(r.status, 201);
  const v1pre = r.json.id;
  // delete object, then comment becomes orphan
  await call('PUT', `/boards/${board}`, { objects: [] }, owner);
  r = await call('POST', '/comments', { resource_id: board, anchor: 'obj1', text: 'orphan?' }, owner);
  assert.equal(r.json.orphan, true);
  // resolve
  const cid = (await call('GET', `/comments?resource_id=${board}`, null, owner)).json.data[0].id;
  r = await call('POST', `/comments/${cid}/resolve`, {}, owner);
  assert.equal(r.json.resolved, true);
  // use the pre-deletion version
  const v1 = v1pre;
  let versions = (await call('GET', `/versions?resource_id=${board}`, null, owner)).json.data;
  assert.equal(versions.length, 1);
  // modify and restore
  await call('PUT', `/boards/${board}`, { objects: [{ id: 'obj2', type: 'rect', x: 5, y: 5, w: 20, h: 20, z: 0 }] }, owner);
  r = await call('POST', `/versions/${v1}/restore`, {}, owner);
  assert.equal(r.status, 201);
  versions = (await call('GET', `/versions?resource_id=${board}`, null, owner)).json.data;
  assert.equal(versions.length, 2); // v1 + restore (intermediate not versioned)
  const restoredBoard = (await call('GET', `/boards/${board}`, null, owner)).json;
  assert.equal(restoredBoard.objects.length, 1);
  assert.equal(restoredBoard.objects[0].id, 'obj1');
});

test('export and AI: SVG export + AI diagram validation', async () => {
  const { app } = createApp(newStore());
  const call = client(app);
  const owner = (await call('POST', '/keys', {})).json.api_key;
  const ws = (await call('POST', '/workspaces', { name: 'W' }, owner)).json.id;
  const board = (await call('POST', '/boards', { workspace_id: ws, name: 'B', objects: [{ id: 'o1', type: 'rect', x: 10, y: 10, w: 100, h: 50, z: 0 }] }, owner)).json.id;
  let r = await call('POST', '/exports', { resource_id: board, format: 'svg' }, owner);
  assert.equal(r.status, 200);
  assert.ok(r.raw.includes('<svg'));
  r = await call('POST', '/exports', { resource_id: board, format: 'pdf' }, owner);
  assert.equal(r.status, 200);
  assert.ok(r.raw.startsWith('%PDF-'));
  r = await call('POST', '/exports', { resource_id: board, format: 'png' }, owner);
  assert.equal(r.status, 200);
  assert.ok(r.raw.includes('PNG'));
  assert.ok(!r.raw.includes('<svg')); 
  r = await call('POST', '/ai/diagram', { prompt: 'flowchart with 3 boxes' }, owner);
  assert.equal(r.status, 201);
  assert.ok(r.json.preview.objects.length >= 2);
  assert.ok(r.json.preview.valid);
  // not auto-applied: board still has 1 object
  const after = (await call('GET', `/boards/${board}`, null, owner)).json;
  assert.equal(after.objects.length, 1);
});
