import http from 'node:http';
import { WebSocketServer } from 'ws';
import { config } from './config.js';
import { newStore } from './store.js';
import { createApp } from './app.js';

const store = newStore();
const { app } = createApp(store);

const server = http.createServer(app);
// WS collaboration mounts in Phase 2 (/collaboration/:id).
server.listen(config.port, () => {
  console.log(`synapse listening on :${config.port} (db=memory pg=${!!config.databaseUrl})`);
});
