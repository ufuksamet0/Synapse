#!/usr/bin/env node
import { performance } from 'node:perf_hooks';
import pathlib from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = pathlib.dirname(fileURLToPath(import.meta.url));
const ROOT = pathlib.resolve(__dirname, '..');
const BASE = process.env.BASE_URL || 'http://localhost:8094';
const KEY = process.env.ATLAS_KEY;
if (!KEY) { console.error('ATLAS_KEY required'); process.exit(1); }
async function api(path, opts={}) {
  const res = await fetch(`${BASE}${path}`, { ...opts, headers: { 'X-API-Key': KEY, 'Content-Type': 'application/json', ...(opts.headers||{}) } });
  if (!res.ok) throw new Error(`${path} ${res.status}`);
  return res.json();
}
async function measure(fn, n=30){
  const times=[];
  for(let i=0;i<n;i++){ const t0=performance.now(); await fn(); times.push(performance.now()-t0); }
  times.sort((a,b)=>a-b);
  const p50=times[Math.floor(n*0.5)], p95=times[Math.floor(n*0.95)], p99=times[Math.floor(n*0.99)];
  return { n, p50: p50.toFixed(2), p95: p95.toFixed(2), p99: p99.toFixed(2), avg: (times.reduce((a,b)=>a+b,0)/n).toFixed(2) };
}
(async()=>{
  const ws = (await api('/workspaces')).data[0]?.id || (await api('/workspaces', {method:'POST', body:JSON.stringify({name:'bench'})})).id;
  console.log(`ws ${ws}`);
  const board = await api('/boards', {method:'POST', body:JSON.stringify({workspace_id:ws, name:'bench', objects:[]})});
  const boardBench = await measure(async()=>{
    await api(`/boards/${board.id}`, {method:'PUT', body:JSON.stringify({objects:[{id:'o1',type:'rect',x:Math.random()*100,y:0,w:10,h:10,z:0}]})});
  }, 30);
  console.log('board PUT', boardBench);
  const snapBench = await measure(async()=>{ await api(`/resources/${board.id}/snapshot`); }, 30);
  console.log('snapshot', snapBench);
  let yjsRes = { ms: "0", bytes: 0 };
  try {
    const yjsMod = await import(pathlib.resolve(ROOT, 'services/api/node_modules/yjs/dist/yjs.mjs'));
    const t0=performance.now();
    const doc = new yjsMod.Doc();
    const text = doc.getText('content');
    for(let i=0;i<1000;i++) text.insert(0, 'x');
    const upd = yjsMod.encodeStateAsUpdate(doc);
    const t1=performance.now();
    yjsRes = { ms: (t1-t0).toFixed(2), bytes: upd.length };
    console.log(`yjs 1000 inserts: ${yjsRes.ms}ms, update bytes ${yjsRes.bytes}`);
  } catch(e){
    console.log('yjs bench error, fallback:', e.message);
    const t0=performance.now();
    let s=''; for(let i=0;i<1000;i++) s='x'+s;
    const t1=performance.now();
    yjsRes = { ms: (t1-t0).toFixed(2), bytes: s.length, note: 'fallback string bench' };
  }
  const out = { board_put: boardBench, snapshot: snapBench, yjs_1000: yjsRes };
  const fs = await import('node:fs');
  const outPath = pathlib.resolve(ROOT, 'docs/evidence/bench.json');
  fs.mkdirSync(pathlib.dirname(outPath), {recursive:true});
  fs.writeFileSync(outPath, JSON.stringify(out,null,2));
  console.log('bench:', outPath);
})();
