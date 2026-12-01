import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as Y from 'yjs';
import { newStore } from '../src/store.js';

test('restart preserves memberships, revoked keys, Yjs documents and binary history', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synapse-state-'));
  try {
    const file = path.join(dir, 'state.json');
    const first = newStore(file);
    first.keys.push({ id: 'k', keyHash: 'hash', revoked: true });
    first.memberships.push({ wsId: 'w', keyId: 'k', status: 'revoked' });
    const doc = new Y.Doc(); doc.getText('content').insert(0, 'offline edit');
    first.docs.set('d', doc);
    first.snapshots.set('d', { clock: 1, update: Y.encodeStateAsUpdate(doc) });
    first.persist();
    const next = newStore(file);
    assert.equal(next.docs.get('d').getText('content').toString(), 'offline edit');
    assert.equal(next.keys[0].revoked, true);
    assert.equal(next.memberships[0].status, 'revoked');
    const restored = new Y.Doc(); Y.applyUpdate(restored, next.snapshots.get('d').update);
    assert.equal(restored.getText('content').toString(), 'offline edit');
    if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  } finally { fs.rmSync(dir, { recursive: true }); }
});
