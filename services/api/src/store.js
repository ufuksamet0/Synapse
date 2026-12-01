/** In-memory live store (+ PG write-through in later phases). */
import { attachPersistence } from "./persistence.js";

export function newStore(filename) {
  return attachPersistence({
    keys: [],
    audit: [],
    aiRuns: [],
    workspaces: [], // {id,name,createdAt}
    memberships: [], // {wsId,keyId,role,status}
    invitations: [], // {id,wsId,role,token,createdAt,used}
    resources: [], // {id,wsId,kind:'board'|'doc',name,createdAt,deleted}
    docs: new Map(), // resourceId -> Y.Doc (authoritative)
    updates: new Map(), // resourceId -> Buffer[] (append-only log)
    snapshots: new Map(), // resourceId -> {clock,update}
    versions: [], // named immutable snapshots
    comments: [],
    checkpoints: [], // {id,resourceId,keyId,clock,createdAt}
  }, filename);
}

export function audit(store, actor, action, ref = '') {
  store.audit.push(`${new Date().toISOString()} ${actor} ${action} ${ref}`);
}
