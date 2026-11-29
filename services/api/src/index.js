import http from 'node:http';
import { WebSocketServer } from 'ws';
import * as Y from 'yjs';
import { config } from './config.js';
import { newStore } from './store.js';
import { createApp } from './app.js';
import * as auth from './auth.js';

const store = newStore();
const { app, canRead, canWrite } = createApp(store);

const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });

// awareness: map key -> {id, clock, state, lastSeen}
const awareness = new Map();
const AWARENESS_TTL = 30000;
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of awareness.entries()) {
    if (now - v.lastSeen > AWARENESS_TTL) awareness.delete(k);
  }
}, 10000);

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const m = url.pathname.match(/^\/collaboration\/([^/]+)$/);
  if (!m) {
    socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
    socket.destroy();
    return;
  }
  const resourceId = m[1];
  const resource = store.resources.find(r => r.id === resourceId && !r.deleted);
  if (!resource) {
    socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
    socket.destroy();
    return;
  }
  // auth via query ?key= or header
  const keyParam = url.searchParams.get('key') || url.searchParams.get('token');
  let raw = keyParam || req.headers['x-api-key'] || '';
  if (!raw && req.headers.authorization?.startsWith('Bearer ')) raw = req.headers.authorization.slice(7);
  const key = raw ? auth.lookup(store, String(raw)) : null;
  if (!key || !canRead(resource.wsId, key.id)) {
    socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    wss.emit('connection', ws, req, { resourceId, key, resource });
  });
});

wss.on('connection', (ws, req, ctx) => {
  const { resourceId, key, resource } = ctx;
  let doc = store.docs.get(resourceId);
  if (!doc) {
    doc = new Y.Doc();
    store.docs.set(resourceId, doc);
  }
  // send initial sync step 1 (state vector)
  const sv = Y.encodeStateVector(doc);
  // y-websocket sync step 1: [0,0, ...sv]
  const step1 = Buffer.concat([Buffer.from([0, 0]), Buffer.from(sv)]);
  ws.send(step1);

  ws.on('message', (data) => {
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
    if (buf.length === 0) return;
    const type = buf[0];
    if (type === 1) {
      // awareness
      const id = key.id;
      awareness.set(`${resourceId}:${id}`, { id, clock: Date.now(), lastSeen: Date.now() });
      // relay to others in same room
      wss.clients.forEach(c => {
        if (c !== ws && c.readyState === 1 && c.resourceId === resourceId) {
          c.send(buf);
        }
      });
      return;
    }
    if (type === 0) {
      const step = buf[1];
      if (step === 0) {
        // client sync step1 -> reply step2
        const clientSV = buf.slice(2);
        const update = Y.encodeStateAsUpdate(doc, clientSV);
        const reply = Buffer.concat([Buffer.from([0, 1]), Buffer.from(update)]);
        ws.send(reply);
      } else if (step === 1) {
        // sync step2: initial state, apply if any
        const update = buf.slice(2);
        if (update.length > 0) {
          if (!canWrite(resource.wsId, key.id)) {
            ws.send(Buffer.from(JSON.stringify({ error: 'revoked write rejected' })));
            return;
          }
          Y.applyUpdate(doc, update);
          // persist
          const list = store.updates.get(resourceId) || [];
          list.push(Buffer.from(update));
          store.updates.set(resourceId, list);
          // compact snapshot every 50 updates
          if (list.length % 50 === 0) {
            store.snapshots.set(resourceId, { clock: list.length, update: Y.encodeStateAsUpdate(doc) });
          }
          // broadcast to others
          wss.clients.forEach(c => {
            if (c !== ws && c.readyState === 1 && c.resourceId === resourceId) {
              c.send(Buffer.concat([Buffer.from([0, 2]), Buffer.from(update)]));
            }
          });
        }
      } else if (step === 2) {
        const update = buf.slice(2);
        if (update.length > 4 * 1024 * 1024) return; // cap
        if (!canWrite(resource.wsId, key.id)) {
          ws.send(Buffer.from(JSON.stringify({ error: 'revoked write rejected' })));
          return;
        }
        // sanitize text deltas: if doc has text, check for script injection
        // Yjs update is binary; we apply then re-sanitize text content if needed
        Y.applyUpdate(doc, update);
        try {
          const text = doc.getText('content');
          if (text) {
            const raw = text.toString();
            if (/<script|javascript:|on\w+=/i.test(raw)) {
              const clean = raw.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '').replace(/\s+on\w+\s*=/gi, ' data-on=');
              if (clean !== raw) {
                doc.transact(() => {
                  text.delete(0, text.length);
                  text.insert(0, clean);
                });
              }
            }
          }
        } catch {}
        const list = store.updates.get(resourceId) || [];
        list.push(Buffer.from(update));
        store.updates.set(resourceId, list);
        if (list.length % 50 === 0) {
          store.snapshots.set(resourceId, { clock: list.length, update: Y.encodeStateAsUpdate(doc) });
        }
        wss.clients.forEach(c => {
          if (c !== ws && c.readyState === 1 && c.resourceId === resourceId) {
            c.send(Buffer.concat([Buffer.from([0, 2]), Buffer.from(update)]));
          }
        });
      }
    }
  });

  ws.resourceId = resourceId;
  ws.keyId = key.id;
});

server.listen(config.port, () => {
  console.log(`synapse listening on :${config.port} (db=memory pg=${!!config.databaseUrl})`);
});
