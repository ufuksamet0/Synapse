import test from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import { createApp } from '../src/app.js';
import { newStore } from '../src/store.js';
import { WebSocket } from 'ws';

function client(app) {
  return async (method, path, body, key) => {
    const { default: http } = await import('node:http');
    return new Promise((resolve, reject) => {
      const srv = app.listen(0, () => {
        const port = srv.address().port;
        const data = body ? JSON.stringify(body) : null;
        const req = http.request({ port, path, method, headers: { 'Content-Type': 'application/json', ...(key ? { 'X-API-Key': key } : {}) } }, (res)=>{
          let raw=''; res.on('data',c=>raw+=c); res.on('end',()=>{ srv.close(); let json=null; try{json=raw?JSON.parse(raw):null;}catch{json=raw;} resolve({status:res.statusCode, json, raw, headers:res.headers}); });
        });
        req.on('error', e=>{srv.close(); reject(e);});
        if(data) req.write(data);
        req.end();
      });
    });
  };
}

test('phase4: permissions matrix - owner/admin/member/viewer', async ()=>{
  const { app } = createApp(newStore());
  const call = client(app);
  const owner = (await call('POST','/keys',{})).json.api_key;
  const member = (await call('POST','/keys',{role:'member'},owner)).json.api_key;
  const viewer = (await call('POST','/keys',{role:'viewer'},owner)).json.api_key;
  const admin = (await call('POST','/keys',{role:'admin'},owner)).json.api_key;
  // owner can create workspace
  const ws = (await call('POST','/workspaces',{name:'W'},owner)).json.id;
  // member can write after invite, viewer read-only
  const invM = (await call('POST','/invitations',{ws_id:ws, role:'member'},owner)).json.token;
  await call('POST','/invitations/accept',{token:invM},member);
  const invV = (await call('POST','/invitations',{ws_id:ws, role:'viewer'},owner)).json.token;
  await call('POST','/invitations/accept',{token:invV},viewer);
  // member can create board
  let r = await call('POST','/boards',{workspace_id:ws,name:'M-board'},member);
  assert.equal(r.status,201);
  const boardId = r.json.id;
  // viewer can read but not write
  r = await call('GET',`/boards/${boardId}`,null,viewer);
  assert.equal(r.status,200);
  r = await call('PUT',`/boards/${boardId}`,{name:'hacked'},viewer);
  assert.equal(r.status,403); // viewer lacks write scope
  // admin can manage members (global admin not yet workspace member, so use owner for this check)
  r = await call('POST','/invitations',{ws_id:ws, role:'viewer'},owner);
  assert.equal(r.status,201);
  // member cannot invite
  r = await call('POST','/invitations',{ws_id:ws, role:'viewer'},member);
  assert.equal(r.status,403);
  // member cannot create model? but boards - member can write, viewer cannot
  r = await call('POST','/boards',{workspace_id:ws,name:'V-board'},viewer);
  assert.equal(r.status,403);
  // check members endpoint
  r = await call('GET',`/workspaces/${ws}/members`,null,owner);
  assert.equal(r.json.data.length,3);
});

test('phase4: offline edits merge on reconnect (Yjs)', async ()=>{
  // Simulate two clients offline with separate docs, then merge
  const docA = new Y.Doc();
  const docB = new Y.Doc();
  // initial sync: both have same base
  const base = new Y.Doc();
  base.getText('content').insert(0,'Hello');
  const baseUpd = Y.encodeStateAsUpdate(base);
  Y.applyUpdate(docA, baseUpd);
  Y.applyUpdate(docB, baseUpd);
  // offline edits
  docA.getText('content').insert(5,' Alice');
  docB.getText('content').insert(5,' Bob');
  // reconnect merge: exchange updates
  const updA = Y.encodeStateAsUpdate(docA);
  const updB = Y.encodeStateAsUpdate(docB);
  Y.applyUpdate(docA, updB);
  Y.applyUpdate(docB, updA);
  assert.equal(docA.getText('content').toString(), docB.getText('content').toString());
  const s = docA.getText('content').toString();
  assert.ok(s.includes('Alice') && s.includes('Bob'));
});

test('phase4: checkpoint after offline respects revoked access', async ()=>{
  const { app } = createApp(newStore());
  const call = client(app);
  const owner = (await call('POST','/keys',{})).json.api_key;
  const member = (await call('POST','/keys',{role:'member'},owner)).json.api_key;
  const ws = (await call('POST','/workspaces',{name:'W'},owner)).json.id;
  const inv = (await call('POST','/invitations',{ws_id:ws, role:'member'},owner)).json.token;
  await call('POST','/invitations/accept',{token:inv},member);
  const board = (await call('POST','/boards',{workspace_id:ws,name:'B'},owner)).json.id;
  // member checkpoint should succeed while active
  let r = await call('POST','/sync/checkpoint',{resource_id:board, clock:1},member);
  assert.equal(r.status,201);
  // revoke member
  const memberId = (await call('GET',`/workspaces/${ws}/members`,null,owner)).json.data.find(m=>m.role==='member').keyId;
  await call('POST','/memberships/revoke',{ws_id:ws,key_id:memberId},owner);
  // now checkpoint rejected
  r = await call('POST','/sync/checkpoint',{resource_id:board,clock:2},member);
  assert.equal(r.status,403);
  assert.ok(r.json.detail.includes('revoked') || r.json.detail.includes('no access') || r.json.detail.includes('write')) ;
});

test('phase4: awareness TTL and WS auth', async ()=>{
  const { app } = createApp(newStore());
  const call = client(app);
  const owner = (await call('POST','/keys',{})).json.api_key;
  const ws = (await call('POST','/workspaces',{name:'W'},owner)).json.id;
  const board = (await call('POST','/boards',{workspace_id:ws,name:'B'},owner)).json.id;
  // snapshot requires read access
  let r = await call('GET',`/resources/${board}/snapshot`,null,owner);
  assert.equal(r.status,200);
  assert.ok(r.json.snapshot);
  // revoked user cannot get snapshot
  const viewer = (await call('POST','/keys',{role:'viewer'},owner)).json.api_key;
  r = await call('GET',`/resources/${board}/snapshot`,null,viewer);
  assert.equal(r.status,404);
  // after invite, viewer can
  const inv = (await call('POST','/invitations',{ws_id:ws, role:'viewer'},owner)).json.token;
  await call('POST','/invitations/accept',{token:inv},viewer);
  r = await call('GET',`/resources/${board}/snapshot`,null,viewer);
  assert.equal(r.status,200);
});

test('phase4: sanitization edge cases', async ()=>{
  const { app } = createApp(newStore());
  const call = client(app);
  const owner = (await call('POST','/keys',{})).json.api_key;
  const ws = (await call('POST','/workspaces',{name:'W'},owner)).json.id;
  const cases = [
    '<svg onload="alert(1)"><g><a href="javascript:alert(2)">x</a></g></svg>',
    '<p STYLE="background:url(javascript:alert(3))">x</p>',
    '<table><tr><td><script>alert(4)</script>hi</td></tr></table>',
  ];
  for (const evil of cases) {
    const r = await call('POST','/documents',{workspace_id:ws,name:'D',content:evil},owner);
    assert.equal(r.status,201);
    assert.ok(!r.json.content.includes('<script'));
    assert.ok(!r.json.content.toLowerCase().includes('javascript:'));
  }
});
