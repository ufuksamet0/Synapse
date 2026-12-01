import http from 'node:http';
import { WebSocketServer } from 'ws';
import * as Y from 'yjs';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import * as sync from 'y-protocols/sync';
import { config } from './config.js';
import { newStore } from './store.js';
import { createApp } from './app.js';
import * as auth from './auth.js';
const store = newStore(process.env.STATE_PATH || '.data/synapse.json');
const { app, canRead, canWrite } = createApp(store);
const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 * 1024 });
function hasAccess(client, write = false) {
 const key = store.keys.find(k => k.id === client.keyId);
 const resource = store.resources.find(r => r.id === client.resourceId && !r.deleted);
 return !store.storageFailed && key && !key.revoked && resource && (write ? canWrite(resource.wsId, key.id) : canRead(resource.wsId, key.id));
}
function broadcast(resourceId, bytes, except) {
 for (const client of wss.clients) {
  if (!hasAccess(client)) { client.close(1008, 'Access revoked'); continue; }
  if (client !== except && client.resourceId === resourceId && client.readyState === 1) client.send(bytes);
 }
}
server.on('upgrade', (req, socket, head) => {
 const url = new URL(req.url, 'http://localhost');
 const match = url.pathname.match(/^\/collaboration\/([^/]+)$/);
 const raw = url.searchParams.get('key') || req.headers['x-api-key'] || req.headers.authorization?.replace(/^Bearer /, '') || '';
 const key = auth.lookup(store, String(raw));
 const resource = match && store.resources.find(r => r.id === match[1] && !r.deleted);
 if (!key || !resource || !canRead(resource.wsId, key.id)) { socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n'); return; }
 wss.handleUpgrade(req, socket, head, ws => { ws.resourceId = resource.id; ws.keyId = key.id; wss.emit('connection', ws); });
});
wss.on('connection', ws => {
 let doc = store.docs.get(ws.resourceId);
 if (!doc) { doc = new Y.Doc(); store.docs.set(ws.resourceId, doc); }
 const resource=store.resources.find(r=>r.id===ws.resourceId);
 if(resource?.kind==='document'){
  const rich=doc.getXmlFragment('default');
  const legacy=doc.getText('content').toString();
  if(rich.length===0&&legacy){
   const paragraph=new Y.XmlElement('paragraph');const text=new Y.XmlText();
   text.insert(0,legacy.replace(/<[^>]+>/g,' '));paragraph.insert(0,[text]);rich.insert(0,[paragraph]);store.persist();
  }
 }
 const first = encoding.createEncoder(); encoding.writeVarUint(first, 0); sync.writeSyncStep1(first, doc);
 ws.send(encoding.toUint8Array(first));
 ws.on('message', bytes => {
  try {
   if (!hasAccess(ws)) { ws.close(1008, 'Access revoked'); return; }
   const decoder = decoding.createDecoder(new Uint8Array(bytes));
   const type = decoding.readVarUint(decoder);
   if (type === 1) { broadcast(ws.resourceId, bytes, ws); return; }
   if (type !== 0) return;
   const step = decoding.readVarUint(decoder);
   const update = decoding.readVarUint8Array(decoder);
   if (step === 0) { const reply = encoding.createEncoder(); encoding.writeVarUint(reply, 0); sync.writeSyncStep2(reply, doc, update); ws.send(encoding.toUint8Array(reply)); return; }
   if (step !== 1 && step !== 2) return;
   if (!hasAccess(ws, true)) { ws.close(1008, 'Write access required'); return; }
   const trial = new Y.Doc(); Y.applyUpdate(trial, Y.encodeStateAsUpdate(doc));
   try { Y.applyUpdate(trial, update); } finally { trial.destroy(); }
   Y.applyUpdate(doc, update);
   if(resource?.kind==='document'&&doc.getXmlFragment('default').length){resource.plain=doc.getXmlFragment('default').toString().replace(/<[^>]+>/g,' ');}
   const history = store.updates.get(ws.resourceId) || [];
   history.push(Buffer.from(update)); store.updates.set(ws.resourceId, history);
   if (history.length >= 50) { store.snapshots.set(ws.resourceId, { clock: Date.now(), update: Y.encodeStateAsUpdate(doc) }); store.updates.set(ws.resourceId, []); }
   store.persist();
   const message = encoding.createEncoder(); encoding.writeVarUint(message, 0); sync.writeUpdate(message, update);
   broadcast(ws.resourceId, encoding.toUint8Array(message), ws);
  } catch { ws.close(1007, 'Invalid collaboration message or unavailable storage'); }
 });
});
const accessTimer = setInterval(() => { for (const client of wss.clients) if (!hasAccess(client)) client.close(1008, 'Access revoked'); }, 1000);
accessTimer.unref();
server.listen(config.port, '0.0.0.0', () => console.log(`synapse listening on :${config.port} (durable state)`));
