import { webcrypto } from 'node:crypto';

// Minimal y-websocket protocol subset (compatible reads for y-websocket clients):
// message 0 = sync: {step:0 state-vector} -> reply {step:1 state-update} then {step:2 update} for queued.
// message 1 = awareness (relayed, TTL enforced server-side).
// message 2 = update: applied to authoritative doc iff writer has write access.
export const MSG_SYNC = 0;
export const MSG_AWARENESS = 1;

async function yjs() {
  return await import('yjs');
}

function readVarUint(dec) {
  let num = 0;
  let mult = 1;
  let len = 0;
  let b;
  do {
    b = dec.arr[dec.pos++];
    num += (b & 0x7f) * mult;
    mult *= 128;
    len++;
    if (len > 5) throw new Error('varuint overflow');
  } while (b >= 128);
  return num;
}

function writeVarUint(enc, num) {
  while (num > 127) {
    enc.push(128 | (127 & num));
    num >>>= 7;
  }
  enc.push(num);
}

function encodeSyncStep1(sv) {
  const out = [MSG_SYNC, 0];
  for (const b of sv) out.push(b);
  return Buffer.from(out);
}

function encodeSyncStep2(update) {
  const out = [MSG_SYNC, 1];
  for (const b of update) out.push(b);
  return Buffer.from(out);
}

function encodeUpdate(update) {
  const out = [MSG_SYNC, 2];
  for (const b of update) out.push(b);
  return Buffer.from(out);
}

export function decodeMsg(buf) {
  const arr = new Uint8Array(buf);
  if (arr.length === 0) throw new Error('empty message');
  return { type: arr[0], rest: arr.slice(1) };
}

/** Handle one client message. Returns Buffer[] replies. */
export async function handleMessage(Y, doc, msg, hasWrite) {
  const replies = [];
  const { type, rest } = decodeMsg(msg);
  if (type !== MSG_SYNC) {
    if (type === MSG_AWARENESS) return { relay: true, replies }; // awareness relayed with TTL
    return { replies };
  }
  if (rest.length === 0) return { replies };
  const step = rest[0];
  if (step === 0) {
    // SyncStep1: client state vector -> reply with our missing updates.
    const sv = rest.slice(1);
    const update = Y.encodeStateAsUpdate(doc, sv);
    replies.push(encodeSyncStep2(update));
  } else if (step === 2) {
    // Update: apply only with write access (revoked writers rejected, never merged).
    if (!hasWrite) return { rejected: true, replies };
    const update = rest.slice(1);
    if (update.length > 4 * 1024 * 1024) return { rejected: true, replies };
    Y.applyUpdate(doc, update);
    replies.push(encodeUpdate(update)); // echo for broadcast
  }
  return { replies };
}

export function snapshot(Y, doc) {
  return Buffer.from(Y.encodeStateAsUpdate(doc));
}

export function stateVector(Y, doc) {
  return Buffer.from(Y.encodeStateVector(doc));
}

export function diffUpdate(Y, doc, sv) {
  return Buffer.from(Y.encodeStateAsUpdate(doc, Buffer.from(sv)));
}
