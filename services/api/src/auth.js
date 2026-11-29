import crypto from 'node:crypto';

export const ROLES = {
  owner: ['manage', 'write', 'read'],
  admin: ['manage', 'write', 'read'],
  member: ['write', 'read'],
  viewer: ['read'],
};
export const VALID_ROLES = Object.keys(ROLES);

export function hashKey(raw) {
  return crypto.createHash('sha256').update('synapse-key:' + raw).digest('hex');
}

export function newRawKey() {
  return 'sy_' + crypto.randomBytes(24).toString('hex');
}

export function bootstrapOwner(store) {
  if (store.keys.length > 0) return null;
  const raw = newRawKey();
  const k = {
    id: 'key_' + raw.slice(3, 9), prefix: raw.slice(0, 9), keyHash: hashKey(raw),
    role: 'owner', scopes: ROLES.owner, revoked: false, createdAt: new Date().toISOString(),
  };
  store.keys.push(k);
  return { key: k, raw };
}

export function lookup(store, raw) {
  if (!raw) return null;
  const h = hashKey(raw);
  for (const k of store.keys) {
    if (!k.revoked && crypto.timingSafeEqual(Buffer.from(h), Buffer.from(k.keyHash))) return k;
  }
  return null;
}

export function allows(key, scope) {
  return !!key && key.scopes.includes(scope);
}
