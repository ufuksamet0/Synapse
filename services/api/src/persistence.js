import fs from 'node:fs';
import path from 'node:path';
import * as Y from 'yjs';

function encode(value) {
  if (value instanceof Y.Doc) return { $ydoc: Buffer.from(Y.encodeStateAsUpdate(value)).toString('base64') };
  if (value instanceof Uint8Array) return { $bytes: Buffer.from(value).toString('base64') };
  if (value instanceof Map) return { $map: [...value].map(([k, v]) => [k, encode(v)]) };
  if (Array.isArray(value)) return value.map(encode);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).filter(([, v]) => typeof v !== 'function').map(([k, v]) => [k, encode(v)]));
  return value;
}

function decode(value) {
  if (value?.$ydoc) { const doc = new Y.Doc(); Y.applyUpdate(doc, Buffer.from(value.$ydoc, 'base64')); return doc; }
  if (value?.$bytes !== undefined) return Buffer.from(value.$bytes, 'base64');
  if (value?.$map) return new Map(value.$map.map(([k, v]) => [k, decode(v)]));
  if (Array.isArray(value)) return value.map(decode);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, decode(v)]));
  return value;
}

/** Atomic single-process snapshot. Call before acknowledging HTTP/WS writes. */
export function attachPersistence(store, filename) {
  if (!filename) return store;
  const target = path.resolve(filename);
  fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
  if (fs.existsSync(target)) {
    const saved = JSON.parse(fs.readFileSync(target, 'utf8'));
    if (saved.version !== 1) throw new Error('Unsupported state version');
    Object.assign(store, decode(saved.state));
  }
  Object.defineProperty(store, 'storageFailed', { value: false, writable: true, enumerable: false });
  Object.defineProperty(store, 'persist', { value: () => {
    try {
    const tmp = `${target}.tmp`;
    const fd = fs.openSync(tmp, 'w', 0o600);
    try {
      fs.writeFileSync(fd, JSON.stringify({ version: 1, state: encode(store) }));
      fs.fsyncSync(fd);
    } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, target);
    if (process.platform !== 'win32') {
      const dir = fs.openSync(path.dirname(target), 'r');
      try { fs.fsyncSync(dir); } finally { fs.closeSync(dir); }
    }
    } catch (error) { store.storageFailed = true; throw error; }
  }, enumerable: false });
  return store;
}
