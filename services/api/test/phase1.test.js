import test from 'node:test';
import assert from 'node:assert/strict';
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
              try { json = raw ? JSON.parse(raw) : null; } catch { /* non-JSON */ }
              resolve({ status: res.statusCode, json, headers: res.headers });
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

test('health + bootstrap + roles', async () => {
  const { app } = createApp(newStore());
  const call = client(app);
  let r = await call('GET', '/healthz');
  assert.equal(r.status, 200);
  assert.equal(r.json.status, 'ok');
  assert.ok(r.headers['x-request-id']);

  r = await call('POST', '/keys', {});
  assert.equal(r.status, 201);
  const owner = r.json.api_key;
  assert.ok(owner.startsWith('sy_'));

  r = await call('POST', '/keys', {});
  assert.equal(r.status, 401);

  r = await call('POST', '/keys', { role: 'member' }, owner);
  assert.equal(r.status, 201);
  const member = r.json.api_key;

  r = await call('POST', '/keys', { role: 'viewer' }, owner);
  const viewer = r.json.api_key;

  r = await call('POST', '/keys', {}, viewer);
  assert.equal(r.status, 403);

  r = await call('POST', '/keys', { role: 'root' }, owner);
  assert.equal(r.status, 422);

  r = await call('GET', '/metrics', null, member);
  assert.equal(r.status, 200);

  // keys are hashed at rest; listing exposes prefixes only
  r = await call('GET', '/keys', null, owner);
  assert.equal(r.status, 200);
  assert.ok(r.json.data.every((k) => !('api_key' in k) && !('keyHash' in k) && !('key_hash' in k)));
});

test('workspaces + invitations + revoke', async () => {
  const { app } = createApp(newStore());
  const call = client(app);
  const owner = (await call('POST', '/keys', {})).json.api_key;
  const member = (await call('POST', '/keys', { role: 'member' }, owner)).json.api_key;

  let r = await call('POST', '/workspaces', { name: 'Studio' }, owner);
  assert.equal(r.status, 201);
  const ws = r.json.id;

  r = await call('GET', '/workspaces', null, member);
  assert.equal(r.status, 200);
  assert.equal(r.json.data.length, 0);

  r = await call('POST', '/invitations', { ws_id: ws, role: 'member' }, member);
  assert.equal(r.status, 403); // non-manager cannot invite

  r = await call('POST', '/invitations', { ws_id: ws, role: 'member' }, owner);
  assert.equal(r.status, 201);
  const token = r.json.token;

  r = await call('POST', '/invitations', { ws_id: ws, role: 'super' }, owner);
  assert.equal(r.status, 422);

  r = await call('POST', '/invitations/accept', { token }, member);
  assert.equal(r.status, 200);

  r = await call('GET', '/workspaces', null, member);
  assert.equal(r.json.data.length, 1);

  r = await call('GET', `/workspaces/${ws}/members`, null, member);
  assert.equal(r.json.data.length, 2);

  // member cannot revoke; owner can; last owner protected
  r = await call('POST', '/memberships/revoke', { ws_id: ws, key_id: 'x' }, member);
  assert.equal(r.status, 403);
  const memberId = r.json; // unused
  void memberId;
  const members = (await call('GET', `/workspaces/${ws}/members`, null, owner)).json.data;
  const memberKey = members.find((m) => m.role === 'member');
  r = await call('POST', '/memberships/revoke', { ws_id: ws, key_id: memberKey.keyId }, owner);
  assert.equal(r.status, 200);

  r = await call('GET', '/workspaces', null, member);
  assert.equal(r.json.data.length, 0); // revoked: workspace invisible
});

test('guardrails: rate limit + body cap + headers', async () => {
  const { app } = createApp(newStore());
  const call = client(app);
  let r = await call('GET', '/healthz');
  assert.equal(r.headers['x-content-type-options'], 'nosniff');
  assert.equal(r.headers['x-frame-options'], 'DENY');
  const big = 'x'.repeat(4 * 1024 * 1024 + 10);
  r = await call('POST', '/keys', { name: big });
  assert.equal(r.status, 413);
  // default 300 RPM: burst through it (fast localhost loop)
  let limited = false;
  for (let i = 0; i < 320; i++) {
    r = await call('GET', '/healthz');
    if (r.status === 429) { limited = true; break; }
  }
  assert.ok(limited, 'expected a 429 within the burst');
  assert.equal(r.headers['retry-after'], '60');
});
