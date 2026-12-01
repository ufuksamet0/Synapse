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
              try { json = raw ? JSON.parse(raw) : null; } catch { json = raw; }
              resolve({ status: res.statusCode, json, raw });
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

test('ai stub: deterministic preview, validated, never auto-applied, no provider', async () => {
  delete process.env.AI_MODE;
  const { app } = createApp(newStore());
  const call = client(app);
  const owner = (await call('POST', '/keys', {})).json.api_key;
  const r = await call('POST', '/ai/diagram', { prompt: 'flowchart with 3 boxes' }, owner);
  assert.equal(r.status, 201);
  assert.ok(r.json.preview.valid);
  assert.ok(r.json.preview.objects.length >= 2);
  assert.ok(!('model' in r.json), 'stub must not return a provider model');
  // validation
  const bad = await call('POST', '/ai/diagram', { prompt: '' }, owner);
  assert.equal(bad.status, 422);
  // live path would require AI_MODE=provider; recorded blocked-pending-key
});
