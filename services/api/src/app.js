import crypto from 'node:crypto';
import express from 'express';
import { config } from './config.js';
import * as auth from './auth.js';
import { newStore, audit } from './store.js';

export function cid(req) {
  return req.headers['x-request-id'] || crypto.randomUUID().slice(0, 8);
}

export function problem(res, c, status, title, detail) {
  res.set('X-Request-ID', c);
  return res.status(status).json({
    type: `https://synapse.local/problems/${title.toLowerCase().replace(/ /g, '-')}`,
    title, status, detail, instance: c,
  });
}

const buckets = new Map();

export function createApp(store) {
  const app = express();
  app.disable('x-powered-by');

  // CORS allow-list (browser console on :3000).
  app.use((req, res, next) => {
    const o = req.headers.origin;
    if (o === 'http://localhost:3000' || o === 'http://127.0.0.1:3000') {
      res.set('Access-Control-Allow-Origin', o);
      res.set('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
      res.set('Access-Control-Allow-Headers', 'X-API-Key,Authorization,Content-Type,X-Request-ID,Idempotency-Key');
      res.set('Access-Control-Max-Age', '600');
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  app.use(express.json({ limit: config.bodyLimitBytes }));
  app.use((req, res, next) => {
    const cl = parseInt(req.headers['content-length'] || '0', 10);
    if (cl > config.bodyLimitBytes) return problem(res, cid(req), 413, 'Payload Too Large', 'body exceeds limit');
    next();
  });

  // Per-identity rate limit (single replica).
  app.use((req, res, next) => {
    const raw = req.headers['x-api-key'] || req.headers.authorization || '';
    const id = raw ? 'key:' + String(raw).slice(0, 12) : 'ip:' + req.ip;
    const now = Date.now();
    const window = 60_000;
    let b = buckets.get(id) || [];
    b = b.filter((t) => now - t < window);
    if (b.length >= config.rateLimitRpm) {
      res.set('Retry-After', '60');
      return problem(res, cid(req), 429, 'Rate Limited', 'per-identity rate limit (single replica)');
    }
    b.push(now);
    buckets.set(id, b);
    next();
  });

  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('X-Frame-Options', 'DENY');
    next();
  });

  function currentKey(req) {
    let raw = req.headers['x-api-key'] || '';
    if (!raw && req.headers.authorization?.startsWith('Bearer ')) raw = req.headers.authorization.slice(7);
    return raw ? auth.lookup(store, String(raw)) : null;
  }

  function require(...scopes) {
    return (req, res, next) => {
      if (store.keys.length === 0 && req.path === '/keys' && req.method === 'POST') return next();
      const k = currentKey(req);
      if (!k) return problem(res, cid(req), 401, 'Unauthorized', 'valid X-API-Key required');
      for (const s of scopes) {
        if (!auth.allows(k, s)) return problem(res, cid(req), 403, 'Forbidden', `scope '${s}' required (role: ${k.role})`);
      }
      req.key = k;
      next();
    };
  }

  app.get('/healthz', (req, res) => {
    res.set('X-Request-ID', cid(req));
    res.json({ status: 'ok' });
  });

  app.get('/readyz', (req, res) => {
    res.set('X-Request-ID', cid(req));
    res.json({ ready: true, db: 'memory', pg: !!config.databaseUrl });
  });

  app.get('/metrics', require('read'), (req, res) => {
    res.set('X-Request-ID', cid(req));
    res.json({ keys: store.keys.length, workspaces: store.workspaces.length, resources: store.resources.length, audit: store.audit.length });
  });

  app.post('/keys', require('manage'), (req, res) => {
    const c = cid(req);
    const role = req.body?.role || 'member';
    if (!auth.VALID_ROLES.includes(role)) return problem(res, c, 422, 'Unprocessable', `unknown role '${role}'`);
    const boot = auth.bootstrapOwner(store);
    if (boot) {
      audit(store, 'bootstrap', 'key.create', boot.key.prefix);
      return res.status(201).json({ id: boot.key.id, api_key: boot.raw, prefix: boot.key.prefix, role: boot.key.role, scopes: boot.key.scopes, note: 'first key bootstraps owner' });
    }
    const raw = auth.newRawKey();
    const k = { id: 'key_' + raw.slice(3, 9), prefix: raw.slice(0, 9), keyHash: auth.hashKey(raw), role, scopes: auth.ROLES[role], revoked: false, createdAt: new Date().toISOString() };
    store.keys.push(k);
    audit(store, req.key.id, 'key.create', k.id);
    res.status(201).json({ id: k.id, api_key: raw, prefix: k.prefix, role: k.role, scopes: k.scopes });
  });

  app.get('/keys', require('manage'), (req, res) => {
    res.set('X-Request-ID', cid(req));
    res.json({ data: store.keys.map((k) => ({ id: k.id, prefix: k.prefix, role: k.role, revoked: k.revoked, created_at: k.createdAt })) });
  });

  app.delete('/keys/:id', require('manage'), (req, res) => {
    const c = cid(req);
    const k = store.keys.find((x) => x.id === req.params.id);
    if (!k) return problem(res, c, 404, 'Not Found', 'key');
    if (store.keys.filter((x) => !x.revoked).length <= 1 && !k.revoked) {
      return problem(res, c, 409, 'Conflict', 'cannot revoke the last active key');
    }
    k.revoked = true;
    audit(store, req.key.id, 'key.revoke', k.id);
    res.json({ id: k.id, revoked: true });
  });

  // ---- workspaces ----
  function wsRole(wsId, keyId) {
    if (!keyId) return null;
    const m = store.memberships.find((x) => x.wsId === wsId && x.keyId === keyId && x.status === 'active');
    return m ? m.role : null;
  }

  app.post('/workspaces', require('write'), (req, res) => {
    const c = cid(req);
    const name = (req.body?.name || '').trim();
    if (!name || name.length > 128) return problem(res, c, 400, 'Bad Request', 'name required (<=128)');
    const ws = { id: 'ws_' + crypto.randomBytes(6).toString('hex'), name, createdAt: new Date().toISOString() };
    store.workspaces.push(ws);
    store.memberships.push({ wsId: ws.id, keyId: req.key.id, role: 'owner', status: 'active' });
    audit(store, req.key.id, 'workspace.create', ws.id);
    res.status(201).json(ws);
  });

  app.get('/workspaces', require('read'), (req, res) => {
    res.set('X-Request-ID', cid(req));
    const mine = store.memberships.filter((m) => m.keyId === req.key.id && m.status === 'active').map((m) => m.wsId);
    res.json({ data: store.workspaces.filter((w) => mine.includes(w.id)) });
  });

  app.get('/workspaces/:id', require('read'), (req, res) => {
    const c = cid(req);
    const w = store.workspaces.find((x) => x.id === req.params.id);
    if (!w || !wsRole(w.id, req.key.id)) return problem(res, c, 404, 'Not Found', 'workspace');
    res.set('X-Request-ID', c);
    res.json({ ...w, role: wsRole(w.id, req.key.id) });
  });

  // ---- invitations ----
  app.post('/invitations', require('write'), (req, res) => {
    const c = cid(req);
    const { ws_id: wsId, role } = req.body || {};
    const myRole = wsRole(wsId, req.key.id);
    if (!['owner', 'admin'].includes(myRole)) return problem(res, c, 403, 'Forbidden', 'managers only');
    if (!['member', 'viewer'].includes(role)) return problem(res, c, 422, 'Unprocessable', 'role must be member|viewer');
    const inv = { id: 'inv_' + crypto.randomBytes(6).toString('hex'), wsId, role, token: 'in_' + crypto.randomBytes(16).toString('hex'), createdAt: new Date().toISOString(), used: false };
    store.invitations.push(inv);
    audit(store, req.key.id, 'invitation.create', inv.id);
    res.status(201).json(inv);
  });

  app.post('/invitations/accept', require('write'), (req, res) => {
    const c = cid(req);
    const inv = store.invitations.find((x) => x.token === req.body?.token && !x.used);
    if (!inv) return problem(res, c, 404, 'Not Found', 'invitation');
    inv.used = true;
    store.memberships.push({ wsId: inv.wsId, keyId: req.key.id, role: inv.role, status: 'active' });
    audit(store, req.key.id, 'invitation.accept', inv.id);
    res.json({ ws_id: inv.wsId, role: inv.role });
  });

  app.post('/memberships/revoke', require('write'), (req, res) => {
    const c = cid(req);
    const { ws_id: wsId, key_id: keyId } = req.body || {};
    const myRole = wsRole(wsId, req.key.id);
    if (!['owner', 'admin'].includes(myRole)) return problem(res, c, 403, 'Forbidden', 'managers only');
    const m = store.memberships.find((x) => x.wsId === wsId && x.keyId === keyId && x.status === 'active');
    if (!m) return problem(res, c, 404, 'Not Found', 'membership');
    const owners = store.memberships.filter((x) => x.wsId === wsId && x.role === 'owner' && x.status === 'active');
    if (m.role === 'owner' && owners.length <= 1) return problem(res, c, 409, 'Conflict', 'cannot revoke the last owner');
    m.status = 'revoked';
    audit(store, req.key.id, 'membership.revoke', `${wsId}:${keyId}`);
    res.json({ ws_id: wsId, key_id: keyId, revoked: true });
  });

  app.get('/workspaces/:id/members', require('read'), (req, res) => {
    const c = cid(req);
    if (!wsRole(req.params.id, req.key.id)) return problem(res, c, 404, 'Not Found', 'workspace');
    res.set('X-Request-ID', c);
    res.json({ data: store.memberships.filter((m) => m.wsId === req.params.id) });
  });

  return { app, wsRole };
}
