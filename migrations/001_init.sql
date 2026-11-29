-- Synapse 001: workspaces, memberships, resources, Yjs updates, snapshots, versions, comments, checkpoints
CREATE TABLE IF NOT EXISTS workspaces (id TEXT PRIMARY KEY, name TEXT, created_at TIMESTAMPTZ);
CREATE TABLE IF NOT EXISTS memberships (ws_id TEXT, key_id TEXT, role TEXT, status TEXT, PRIMARY KEY(ws_id,key_id));
CREATE TABLE IF NOT EXISTS resources (id TEXT PRIMARY KEY, ws_id TEXT, kind TEXT, name TEXT, created_at TIMESTAMPTZ, deleted BOOLEAN);
CREATE TABLE IF NOT EXISTS y_updates (resource_id TEXT, seq BIGINT, update BYTEA, PRIMARY KEY(resource_id,seq));
CREATE TABLE IF NOT EXISTS snapshots (resource_id TEXT PRIMARY KEY, clock BIGINT, update BYTEA);
CREATE TABLE IF NOT EXISTS versions (id TEXT PRIMARY KEY, resource_id TEXT, name TEXT, snapshot TEXT, created_at TIMESTAMPTZ);
CREATE TABLE IF NOT EXISTS comments (id TEXT PRIMARY KEY, resource_id TEXT, anchor TEXT, text TEXT, parent_id TEXT, orphan BOOLEAN, resolved BOOLEAN, created_at TIMESTAMPTZ);
