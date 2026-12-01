import crypto from 'node:crypto';
import express from 'express';
import { config } from './config.js';
import * as auth from './auth.js';
import { newStore, audit } from './store.js';
import * as Y from 'yjs';
import { generateDiagram } from './ai.js';
import sharp from 'sharp';
import PDFDocument from 'pdfkit';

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

// sanitization helpers
function sanitizeHTML(html) {
  if (!html || typeof html !== 'string') return '';
  let s = html.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
  s = s.replace(/\s+on\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]*)/gi, '');
  s = s.replace(/javascript:/gi, '');
  s = s.replace(/<(iframe|object|embed|form|style|link|meta|base)[^>]*>.*?<\/\1>/gi, '');
  s = s.replace(/<(iframe|object|embed|form|style|link|meta|base)[^>]*\/?>/gi, '');
  return s.slice(0, 200000);
}

function sanitizeBoardObjects(objects) {
  if (!Array.isArray(objects)) return [];
  const validTypes = new Set(['rect', 'ellipse', 'text', 'line', 'image', 'group']);
  return objects.slice(0, 10000).map(o => {
    const id = String(o.id || crypto.randomUUID()).slice(0, 64);
    const type = validTypes.has(o.type) ? o.type : 'rect';
    const x = Math.max(-10000, Math.min(10000, Number(o.x) || 0));
    const y = Math.max(-10000, Math.min(10000, Number(o.y) || 0));
    const w = Math.max(1, Math.min(5000, Number(o.w) || 100));
    const h = Math.max(1, Math.min(5000, Number(o.h) || 100));
    const z = Math.floor(Number(o.z) || 0);
    const groupId = o.groupId ? String(o.groupId).slice(0, 64) : null;
    const locked = !!o.locked;
    return { id, type, x, y, w, h, z, groupId, locked, text: String(o.text || '').slice(0, 1000) };
  }).sort((a, b) => a.z - b.z);
}

function isValidBoardName(name) {
  return typeof name === 'string' && name.trim().length > 0 && name.length <= 128;
}

export function createApp(store) {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    if (store.storageFailed) return res.status(503).json({detail:'Storage is unavailable. Restart after fixing the data volume.'});
    const end = res.end;
    res.end = function (...args) {
      if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && res.statusCode < 400) {
        try { store.persist?.(); } catch {
          store.storageFailed = true;
          res.statusCode = 503;
          res.setHeader('Content-Type', 'application/json');
          res.removeHeader('Content-Length');
          return end.call(this, JSON.stringify({ detail: 'State could not be committed' }));
        }
      }
      return end.apply(this, args);
    };
    next();
  });

  app.use((req, res, next) => {
    const o = req.headers.origin;
    if (o === 'http://localhost:3000' || o === 'http://127.0.0.1:3000') {
      res.set('Access-Control-Allow-Origin', o);
      res.set('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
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

  function wsRole(wsId, keyId) {
    if (!keyId) return null;
    const m = store.memberships.find((x) => x.wsId === wsId && x.keyId === keyId && x.status === 'active');
    return m ? m.role : null;
  }
  function canRead(wsId, keyId) {
    const r = wsRole(wsId, keyId);
    return !!r;
  }
  function canWrite(wsId, keyId) {
    const r = wsRole(wsId, keyId);
    return r === 'owner' || r === 'admin' || r === 'member';
  }
  function canManage(wsId, keyId) {
    const r = wsRole(wsId, keyId);
    return r === 'owner' || r === 'admin';
  }

  // attach helpers to app for ws handler
  app.locals.store = store;
  app.locals.wsRole = wsRole;
  app.locals.canRead = canRead;
  app.locals.canWrite = canWrite;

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

  // workspaces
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

  app.delete('/workspaces/:id', require('write'), (req, res) => {
    const c = cid(req);
    const w = store.workspaces.find(x => x.id === req.params.id);
    if (!w || wsRole(w.id, req.key.id) !== 'owner') return problem(res, c, 404, 'Not Found', 'workspace');
    w.deleted = true;
    audit(store, req.key.id, 'workspace.delete', w.id);
    res.json({ id: w.id, deleted: true });
  });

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

  app.post('/invitations/accept', require('read'), (req, res) => {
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

  // resources: boards + documents unified
  function ensureResource(wsId, kind, name, keyId) {
    const r = { id: 'res_' + crypto.randomBytes(6).toString('hex'), wsId, kind, name: name || (kind === 'board' ? 'Untitled Board' : 'Untitled Doc'), createdAt: new Date().toISOString(), deleted: false };
    store.resources.push(r);
    // init Y doc
    const doc = new Y.Doc();
    if (kind === 'board') {
      const m = doc.getMap('board');
      m.set('objects', new Y.Array());
      m.set('meta', new Y.Map());
    } else {
      const t = doc.getText('content');
      t.insert(0, '');
    }
    store.docs.set(r.id, doc);
    store.updates.set(r.id, []);
    // initial snapshot
    store.snapshots.set(r.id, { clock: 0, update: Y.encodeStateAsUpdate(doc) });
    audit(store, keyId, 'resource.create', r.id);
    return r;
  }

  app.post('/workspaces/:id/resources', require('write'), (req, res) => {
    const c = cid(req);
    const wsId = req.params.id;
    if (!canWrite(wsId, req.key.id)) return problem(res, c, 403, 'Forbidden', 'write access required');
    const kind = req.body?.kind;
    if (!['board', 'document'].includes(kind)) return problem(res, c, 422, 'Unprocessable', 'kind must be board|document');
    const name = String(req.body?.name || '').slice(0, 128);
    const r = ensureResource(wsId, kind, name, req.key.id);
    res.status(201).json(r);
  });

  app.get('/workspaces/:id/resources', require('read'), (req, res) => {
    const c = cid(req);
    if (!canRead(req.params.id, req.key.id)) return problem(res, c, 404, 'Not Found', 'workspace');
    const kind = req.query.kind;
    let list = store.resources.filter(r => r.wsId === req.params.id && !r.deleted);
    if (kind) list = list.filter(r => r.kind === kind);
    res.set('X-Request-ID', c);
    res.json({ data: list });
  });

  // board/document CRUD convenience aliases
  app.post('/boards', require('write'), (req, res) => {
    const c = cid(req);
    const wsId = req.body?.workspace_id;
    if (!wsId || !canWrite(wsId, req.key.id)) return problem(res, c, 403, 'Forbidden', 'workspace write required');
    const name = String(req.body?.name || 'Untitled Board').slice(0, 128);
    const objects = sanitizeBoardObjects(req.body?.objects || []);
    const r = ensureResource(wsId, 'board', name, req.key.id);
    // apply objects to Y doc
    const doc = store.docs.get(r.id);
    const arr = doc.getMap('board').get('objects');
    // insert sanitized
    doc.transact(() => {
      arr.delete(0, arr.length);
      for (const o of objects) arr.push([o]);
    });
    // persist update
    const upd = Y.encodeStateAsUpdate(doc);
    const list = store.updates.get(r.id) || [];
    list.push(Buffer.from(upd));
    store.updates.set(r.id, list);
    res.status(201).json({ ...r, objects });
  });

  app.get('/boards', require('read'), (req, res) => {
    const wsId = req.query.workspace_id;
    if (wsId && !canRead(wsId, req.key.id)) return problem(res, cid(req), 404, 'Not Found', 'workspace');
    let list = store.resources.filter(r => r.kind === 'board' && !r.deleted);
    if (wsId) list = list.filter(r => r.wsId === wsId);
    res.json({ data: list });
  });

  app.get('/boards/:id', require('read'), (req, res) => {
    const c = cid(req);
    const r = store.resources.find(x => x.id === req.params.id && !x.deleted);
    if (!r || !canRead(r.wsId, req.key.id)) return problem(res, c, 404, 'Not Found', 'board');
    const doc = store.docs.get(r.id);
    let objects = [];
    if (doc) {
      try {
        const arr = doc.getMap('board').get('objects');
        if (arr) objects = arr.toArray();
      } catch {}
    }
    res.set('X-Request-ID', c);
    res.json({ ...r, objects });
  });

  app.put('/boards/:id', require('write'), (req, res) => {
    const c = cid(req);
    const r = store.resources.find(x => x.id === req.params.id && !x.deleted);
    if (!r || !canWrite(r.wsId, req.key.id)) return problem(res, c, 404, 'Not Found', 'board');
    if (req.body?.name) r.name = String(req.body.name).slice(0, 128);
    if (Array.isArray(req.body?.objects)) {
      const objects = sanitizeBoardObjects(req.body.objects);
      const doc = store.docs.get(r.id);
      const arr = doc.getMap('board').get('objects');
      doc.transact(() => {
        arr.delete(0, arr.length);
        for (const o of objects) arr.push([o]);
      });
      const upd = Y.encodeStateAsUpdate(doc);
      const list = store.updates.get(r.id) || [];
      list.push(Buffer.from(upd));
      store.updates.set(r.id, list);
      audit(store, req.key.id, 'board.update', r.id);
      return res.json({ ...r, objects });
    }
    audit(store, req.key.id, 'board.update', r.id);
    res.json(r);
  });

  app.delete('/boards/:id', require('write'), (req, res) => {
    const c = cid(req);
    const r = store.resources.find(x => x.id === req.params.id);
    if (!r || !canWrite(r.wsId, req.key.id)) return problem(res, c, 404, 'Not Found', 'board');
    r.deleted = true;
    audit(store, req.key.id, 'board.delete', r.id);
    res.json({ id: r.id, deleted: true });
  });

  app.post('/documents', require('write'), (req, res) => {
    const c = cid(req);
    const wsId = req.body?.workspace_id;
    if (!wsId || !canWrite(wsId, req.key.id)) return problem(res, c, 403, 'Forbidden', 'workspace write required');
    const name = String(req.body?.name || 'Untitled Document').slice(0, 128);
    const content = sanitizeHTML(String(req.body?.content || ''));
    const r = ensureResource(wsId, 'document', name, req.key.id);
    const doc = store.docs.get(r.id);
    const text = doc.getText('content');
    doc.transact(() => {
      text.delete(0, text.length);
      text.insert(0, content);
    });
    const upd = Y.encodeStateAsUpdate(doc);
    const list = store.updates.get(r.id) || [];
    list.push(Buffer.from(upd));
    // also store plain for search fallback
    r.plain = content;
    res.status(201).json({ ...r, content });
  });

  app.get('/documents', require('read'), (req, res) => {
    const wsId = req.query.workspace_id;
    if (wsId && !canRead(wsId, req.key.id)) return problem(res, cid(req), 404, 'Not Found', 'workspace');
    let list = store.resources.filter(r => r.kind === 'document' && !r.deleted);
    if (wsId) list = list.filter(r => r.wsId === wsId);
    res.json({ data: list });
  });

  app.get('/documents/:id', require('read'), (req, res) => {
    const c = cid(req);
    const r = store.resources.find(x => x.id === req.params.id && !x.deleted);
    if (!r || !canRead(r.wsId, req.key.id)) return problem(res, c, 404, 'Not Found', 'document');
    const doc = store.docs.get(r.id);
    let content = r.plain || '';
    if (doc) {
      try { content = doc.getText('content').toString(); } catch {}
    }
    res.set('X-Request-ID', c);
    res.json({ ...r, content });
  });

  app.put('/documents/:id', require('write'), (req, res) => {
    const c = cid(req);
    const r = store.resources.find(x => x.id === req.params.id && !x.deleted);
    if (!r || !canWrite(r.wsId, req.key.id)) return problem(res, c, 404, 'Not Found', 'document');
    if (req.body?.name) r.name = String(req.body.name).slice(0, 128);
    if (typeof req.body?.content === 'string') {
      const sanitized = sanitizeHTML(req.body.content);
      const doc = store.docs.get(r.id);
      const text = doc.getText('content');
      doc.transact(() => {
        text.delete(0, text.length);
        text.insert(0, sanitized);
      });
      const upd = Y.encodeStateAsUpdate(doc);
      const list = store.updates.get(r.id) || [];
      list.push(Buffer.from(upd));
      r.plain = sanitized;
    }
    audit(store, req.key.id, 'document.update', r.id);
    const doc = store.docs.get(r.id);
    res.json({ ...r, content: doc.getText('content').toString() });
  });

  app.delete('/documents/:id', require('write'), (req, res) => {
    const c = cid(req);
    const r = store.resources.find(x => x.id === req.params.id);
    if (!r || !canWrite(r.wsId, req.key.id)) return problem(res, c, 404, 'Not Found', 'document');
    r.deleted = true;
    audit(store, req.key.id, 'document.delete', r.id);
    res.json({ id: r.id, deleted: true });
  });

  // generic resources
  app.get('/resources/:id', require('read'), (req, res) => {
    const c = cid(req);
    const r = store.resources.find(x => x.id === req.params.id && !x.deleted);
    if (!r || !canRead(r.wsId, req.key.id)) return problem(res, c, 404, 'Not Found', 'resource');
    res.set('X-Request-ID', c);
    res.json(r);
  });

  app.delete('/resources/:id', require('write'), (req, res) => {
    const c = cid(req);
    const r = store.resources.find(x => x.id === req.params.id);
    if (!r || !canWrite(r.wsId, req.key.id)) return problem(res, c, 404, 'Not Found', 'resource');
    r.deleted = true;
    audit(store, req.key.id, 'resource.delete', r.id);
    res.json({ id: r.id, deleted: true });
  });

  // collaboration: snapshot + checkpoint + awareness
  app.get('/resources/:id/access', require('read'), (req, res) => {
    const resource=store.resources.find(r=>r.id===req.params.id&&!r.deleted);
    if(!resource||!canRead(resource.wsId,req.key.id))return problem(res,cid(req),404,'Not Found','resource');
    res.json({read:true,write:canWrite(resource.wsId,req.key.id)});
  });

  app.get('/resources/:id/snapshot', require('read'), (req, res) => {
    const c = cid(req);
    const r = store.resources.find(x => x.id === req.params.id && !x.deleted);
    if (!r || !canRead(r.wsId, req.key.id)) return problem(res, c, 404, 'Not Found', 'resource');
    const doc = store.docs.get(r.id);
    if (!doc) return problem(res, c, 404, 'Not Found', 'doc');
    const snap = Y.encodeStateAsUpdate(doc);
    res.set('X-Request-ID', c);
    res.json({ resource_id: r.id, snapshot: Buffer.from(snap).toString('base64'), clock: store.updates.get(r.id)?.length || 0 });
  });

  app.post('/sync/checkpoint', require('write'), (req, res) => {
    const c = cid(req);
    const { resource_id: rid, clock } = req.body || {};
    const r = store.resources.find(x => x.id === rid && !x.deleted);
    if (!r) return problem(res, c, 404, 'Not Found', 'resource');
    if (!canRead(r.wsId, req.key.id)) return problem(res, c, 403, 'Forbidden', 'no access');
    if (!canWrite(r.wsId, req.key.id)) {
      // revoked writers cannot upload
      return problem(res, c, 403, 'Forbidden', 'write access revoked - local changes not uploaded');
    }
    const cp = { id: 'chk_' + crypto.randomBytes(6).toString('hex'), resourceId: rid, keyId: req.key.id, clock: Number(clock) || 0, createdAt: new Date().toISOString() };
    store.checkpoints.push(cp);
    res.status(201).json(cp);
  });

  app.get('/sync/checkpoints', require('read'), (req, res) => {
    const rid = req.query.resource_id;
    let list = store.checkpoints;
    if (rid) list = list.filter(c => c.resourceId === rid);
    res.json({ data: list });
  });

  // comments
  app.post('/comments', require('write'), (req, res) => {
    const c = cid(req);
    const { resource_id: rid, anchor, text, parent_id } = req.body || {};
    const r = store.resources.find(x => x.id === rid && !x.deleted);
    if (!r || !canRead(r.wsId, req.key.id)) return problem(res, c, 404, 'Not Found', 'resource');
    if (!text || String(text).length > 2000) return problem(res, c, 422, 'Unprocessable', 'text required (<=2000)');
    // orphan handling: if object anchor deleted, mark orphan
    let orphan = false;
    if (anchor && r.kind === 'board') {
      const doc = store.docs.get(rid);
      try {
        const arr = doc.getMap('board').get('objects')?.toArray() || [];
        if (!arr.find(o => o.id === anchor)) orphan = true;
      } catch { orphan = true; }
    }
    // mention detection simple @handle
    const mentions = [...String(text).matchAll(/@(\w+)/g)].map(m => m[1]).slice(0, 10);
    const comment = { id: 'cmt_' + crypto.randomBytes(6).toString('hex'), resourceId: rid, anchor: anchor || null, text: sanitizeHTML(String(text)), parentId: parent_id || null, mentions, author: req.key.id, orphan, resolved: false, createdAt: new Date().toISOString() };
    store.comments.push(comment);
    audit(store, req.key.id, 'comment.create', comment.id);
    res.status(201).json(comment);
  });

  app.get('/comments', require('read'), (req, res) => {
    const rid = req.query.resource_id;
    if (!rid) return problem(res, cid(req), 400, 'Bad Request', 'resource_id required');
    const r = store.resources.find(x => x.id === rid && !x.deleted);
    if (!r || !canRead(r.wsId, req.key.id)) return problem(res, cid(req), 404, 'Not Found', 'resource');
    let list = store.comments.filter(c => c.resourceId === rid);
    if (req.query.resolved !== undefined) {
      const want = req.query.resolved === 'true';
      list = list.filter(c => c.resolved === want);
    }
    res.json({ data: list });
  });

  app.post('/comments/:id/resolve', require('write'), (req, res) => {
    const c = cid(req);
    const cm = store.comments.find(x => x.id === req.params.id);
    if (!cm) return problem(res, c, 404, 'Not Found', 'comment');
    const r = store.resources.find(x => x.id === cm.resourceId);
    if (!canWrite(r.wsId, req.key.id)) return problem(res, c, 403, 'Forbidden', 'write required');
    cm.resolved = true;
    audit(store, req.key.id, 'comment.resolve', cm.id);
    res.json(cm);
  });

  app.delete('/comments/:id', require('write'), (req, res) => {
    const c = cid(req);
    const cm = store.comments.find(x => x.id === req.params.id);
    if (!cm) return problem(res, c, 404, 'Not Found', 'comment');
    const r = store.resources.find(x => x.id === cm.resourceId);
    if (cm.author !== req.key.id && !canManage(r.wsId, req.key.id)) return problem(res, c, 403, 'Forbidden', 'author or manager only');
    cm.deleted = true;
    res.json({ id: cm.id, deleted: true });
  });

  // versions
  app.post('/versions', require('write'), (req, res) => {
    const c = cid(req);
    const { resource_id: rid, name } = req.body || {};
    const r = store.resources.find(x => x.id === rid && !x.deleted);
    if (!r || !canWrite(r.wsId, req.key.id)) return problem(res, c, 404, 'Not Found', 'resource');
    const doc = store.docs.get(rid);
    const snap = Y.encodeStateAsUpdate(doc);
    const v = { id: 'ver_' + crypto.randomBytes(6).toString('hex'), resourceId: rid, name: String(name || `v${store.versions.length + 1}`).slice(0, 64), snapshot: Buffer.from(snap).toString('base64'), createdAt: new Date().toISOString(), author: req.key.id };
    store.versions.push(v);
    audit(store, req.key.id, 'version.create', v.id);
    res.status(201).json({ id: v.id, resource_id: v.resourceId, name: v.name, created_at: v.createdAt });
  });

  app.get('/versions', require('read'), (req, res) => {
    const rid = req.query.resource_id;
    if (!rid) return problem(res, cid(req), 400, 'Bad Request', 'resource_id required');
    const r = store.resources.find(x => x.id === rid);
    if (!r || !canRead(r.wsId, req.key.id)) return problem(res, cid(req), 404, 'Not Found', 'resource');
    res.json({ data: store.versions.filter(v => v.resourceId === rid) });
  });

  app.post('/versions/:id/restore', require('write'), (req, res) => {
    const c = cid(req);
    const v = store.versions.find(x => x.id === req.params.id);
    if (!v) return problem(res, c, 404, 'Not Found', 'version');
    const r = store.resources.find(x => x.id === v.resourceId && !x.deleted);
    if (!r || !canWrite(r.wsId, req.key.id)) return problem(res, c, 404, 'Not Found', 'resource');
    const doc = store.docs.get(r.id);
    const snap = Buffer.from(v.snapshot, 'base64');
    // restore as new revision without deleting history: decode snapshot into temp doc and replace current state
    // For CRDT, applying old snapshot on top does not delete newer ops; we must reconstruct.
    const tmp = new Y.Doc();
    Y.applyUpdate(tmp, snap);
    // Replace board objects or doc text accordingly
    if (r.kind === 'board') {
      const srcArr = tmp.getMap('board').get('objects')?.toArray() || [];
      const dstArr = doc.getMap('board').get('objects');
      doc.transact(() => {
        dstArr.delete(0, dstArr.length);
        for (const o of srcArr) dstArr.push([JSON.parse(JSON.stringify(o))]);
      });
    } else {
      const srcText = tmp.getText('content').toString();
      const dstText = doc.getText('content');
      doc.transact(() => {
        dstText.delete(0, dstText.length);
        dstText.insert(0, srcText);
      });
    }
    const newSnap = Y.encodeStateAsUpdate(doc);
    const list = store.updates.get(r.id) || [];
    list.push(Buffer.from(newSnap));
    store.updates.set(r.id, list);
    const nv = { id: 'ver_' + crypto.randomBytes(6).toString('hex'), resourceId: r.id, name: `restore:${v.name}`, snapshot: Buffer.from(newSnap).toString('base64'), createdAt: new Date().toISOString(), author: req.key.id, restoredFrom: v.id };
    store.versions.push(nv);
    audit(store, req.key.id, 'version.restore', `${v.id}->${nv.id}`);
    res.status(201).json({ id: nv.id, restored_from: v.id, name: nv.name });
  });

  // exports
  app.post('/exports', require('read'), async (req, res) => {
    const c = cid(req);
    const { resource_id: rid, format } = req.body || {};
    const r = store.resources.find(x => x.id === rid && !x.deleted);
    if (!r || !canRead(r.wsId, req.key.id)) return problem(res, c, 404, 'Not Found', 'resource');
    if (!['svg', 'png', 'pdf'].includes(format)) return problem(res, c, 422, 'Unprocessable', 'format must be svg, png or pdf');
    if (r.kind === 'document') {
      if(format!=='pdf')return problem(res,c,422,'Unprocessable','Documents export as PDF');
      try{
        const document=store.docs.get(rid);
        const rich=document.getXmlFragment('default');
        const text=(rich.length?rich.toString():document.getText('content').toString()).replace(/<[^>]+>/g,' ');
        const pdf=new PDFDocument({margin:48});const chunks=[];
        pdf.on('data',chunk=>chunks.push(chunk));
        const completed=new Promise((resolve,reject)=>{pdf.on('end',resolve);pdf.on('error',reject);});
        pdf.fontSize(20).text(r.name);pdf.moveDown();pdf.fontSize(12).text(text);pdf.end();await completed;
        res.type('application/pdf');return res.send(Buffer.concat(chunks));
      }catch{return problem(res,c,503,'Export Failed','Could not render document');}
    }
    if (r.kind !== 'board') return problem(res,c,422,'Unprocessable','Unsupported resource');
    const doc = store.docs.get(rid);
    let objects = [];
    try { objects = doc.getMap('board').get('objects')?.toArray() || []; } catch {}
    objects = sanitizeBoardObjects(objects);
    // Render validated geometry and escaped labels.
    let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">`;
    svg += `<rect width="800" height="600" fill="#fff"/>`;
    for (const o of objects) {
      if (o.type === 'rect') svg += `<rect x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" fill="#e2e8f0" stroke="#64748b"/>`;
      else if (o.type === 'ellipse') svg += `<ellipse cx="${o.x + o.w/2}" cy="${o.y + o.h/2}" rx="${o.w/2}" ry="${o.h/2}" fill="#e2e8f0" stroke="#64748b"/>`;
      else if (o.type === 'text') svg += `<text x="${o.x}" y="${o.y+16}" font-family="sans-serif" font-size="14">${String(o.text).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}</text>`;
    }
    svg += `</svg>`;
    const id = 'exp_' + crypto.randomBytes(6).toString('hex');
    audit(store, req.key.id, 'export.create', id);
    if (format === 'svg') {
      res.set('Content-Type', 'image/svg+xml');
      return res.send(svg);
    }
    try {
      if (format === 'png') {
        const image = await sharp(Buffer.from(svg)).png().toBuffer();
        res.type('image/png'); return res.send(image);
      }
      const pdf = new PDFDocument({ size: [800, 600], margin: 0 });
      const chunks = [];
      pdf.on('data', chunk => chunks.push(chunk));
      const complete = new Promise((resolve, reject) => { pdf.on('end', resolve); pdf.on('error', reject); });
      for (const object of objects) {
        const o = sanitizeBoardObjects([object])[0];
        if (o.type === 'rect') pdf.rect(o.x, o.y, o.w, o.h).stroke();
        else if (o.type === 'ellipse') pdf.ellipse(o.x+o.w/2, o.y+o.h/2, o.w/2, o.h/2).stroke();
        else if (o.type === 'line') pdf.moveTo(o.x,o.y).lineTo(o.x+o.w,o.y+o.h).stroke();
        else if (o.type === 'text') pdf.fontSize(14).text(o.text,o.x,o.y,{width:o.w,height:o.h});
      }
      pdf.end(); await complete;
      res.type('application/pdf'); return res.send(Buffer.concat(chunks));
    } catch { return problem(res, c, 503, 'Export Failed', 'The export could not be rendered'); }
  });

  // AI diagram
  const AI_ALLOW = new Set(['rect', 'ellipse', 'text', 'line']);
  app.post('/ai/diagram', require('write'), async (req, res) => {
    const c = cid(req);
    const { prompt, resource_id: rid } = req.body || {};
    if (!prompt || String(prompt).length > 1000) return problem(res, c, 422, 'Unprocessable', 'prompt required (<=1000)');
    if (rid) {
      const resource = store.resources.find(x => x.id === rid && !x.deleted);
      if (!resource || !canWrite(resource.wsId, req.key.id)) return problem(res, c, 403, 'Forbidden', 'Write access to the target is required');
    }
    if (process.env.AI_MODE === 'provider') {
      try {
        const result = await generateDiagram(String(prompt));
        const objects = sanitizeBoardObjects(result.objects);
        const run = { id: crypto.randomUUID(), keyId: req.key.id, resourceId: rid || null, model: result.model, createdAt: Date.now(), preview: { objects, valid: true } };
        store.aiRuns.push(run);
        audit(store, req.key.id, 'ai.generate', run.id);
        return res.status(201).json({ preview: run.preview, runId: run.id, model: result.model, note: 'Review before applying to the board' });
      } catch (error) { return problem(res, c, 503, 'AI Unavailable', error.name === 'AbortError' ? 'Provider request timed out' : 'The provider could not generate a valid diagram'); }
    }
    // deterministic adapter: hash prompt -> objects
    const hash = crypto.createHash('sha256').update(String(prompt)).digest('hex');
    const n = 2 + (parseInt(hash.slice(0, 2), 16) % 3);
    const objects = [];
    for (let i = 0; i < n; i++) {
      const t = ['rect', 'ellipse', 'text'][parseInt(hash.slice(i*2+2, i*2+4), 16) % 3];
      if (!AI_ALLOW.has(t)) continue;
      objects.push({ id: 'ai_' + i, type: t, x: 50 + i*120, y: 50 + (i%2)*100, w: 100, h: 60, z: i, text: t === 'text' ? String(prompt).slice(0, 20) : '' });
    }
    const preview = { objects, valid: true, prompt: String(prompt).slice(0, 100) };
    // not auto-applied; client must POST to /boards with approval
    if (rid) {
      const r = store.resources.find(x => x.id === rid);
      if (r && !canWrite(r.wsId, req.key.id)) return problem(res, c, 403, 'Forbidden', 'write required for target');
    }
    audit(store, req.key.id, 'ai.generate', hash.slice(0, 8));
    res.status(201).json({ preview, note: 'validated editable object JSON - call PUT /boards/:id with objects to apply after approval' });
  });

  app.get('/ai/runs', require('read'), (req, res) => {
    res.json({ data: store.aiRuns.filter(run => run.keyId === req.key.id) });
  });

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    return problem(res, cid(req), error.type === 'entity.too.large' ? 413 : 400, 'Invalid Request', 'The request body could not be processed');
  });
  return { app, wsRole, canRead, canWrite };
}
