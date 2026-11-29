"use client";
import { useState, useEffect, useRef } from "react";
import { API_BASE } from "../../lib/api";
import { Badge } from "../../components/ui";

/* Minimal board editor: Canvas2D + layers + inspector + undo/redo + Yjs sync stub */
export default function BoardEditor({ params }: { params: { id: string } }) {
  const id = params.id;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [objects, setObjects] = useState<any[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [key, setKey] = useState("");
  const [history, setHistory] = useState<any[][]>([]);
  const [future, setFuture] = useState<any[][]>([]);

  useEffect(() => {
    const k = sessionStorage.getItem('synapse_key') || '';
    setKey(k);
    if (!k) return;
    fetch(`${API_BASE}/boards/${id}`, { headers: { "X-API-Key": k } }).then(r=>r.json()).then(j=>{ if(j.objects) setObjects(j.objects); }).catch(()=>{});
  }, [id]);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0,0,c.width,c.height);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0,0,c.width,c.height);
    ctx.strokeStyle = '#e2e8f0';
    for(let i=0;i<800;i+=50){ ctx.beginPath(); ctx.moveTo(i,0); ctx.lineTo(i,600); ctx.stroke(); }
    for(let i=0;i<600;i+=50){ ctx.beginPath(); ctx.moveTo(0,i); ctx.lineTo(800,i); ctx.stroke(); }
    for(const o of objects){
      ctx.fillStyle = selected===o.id ? '#c7d2fe' : '#e2e8f0';
      ctx.strokeStyle = selected===o.id ? '#6366f1' : '#64748b';
      if(o.type==='rect') { ctx.fillRect(o.x,o.y,o.w,o.h); ctx.strokeRect(o.x,o.y,o.w,o.h); }
      else if(o.type==='ellipse'){ ctx.beginPath(); ctx.ellipse(o.x+o.w/2,o.y+o.h/2,o.w/2,o.h/2,0,0,Math.PI*2); ctx.fill(); ctx.stroke(); }
      else if(o.type==='text'){ ctx.fillStyle='#0f172a'; ctx.fillText(o.text||'Text', o.x, o.y+14); }
    }
  }, [objects, selected]);

  function pushHistory(next: any[]) {
    setHistory(h=>[...h, objects]);
    setFuture([]);
    setObjects(next);
    persist(next);
  }
  function undo(){ if(history.length===0) return; const prev=history[history.length-1]; setFuture(f=>[...f, objects]); setHistory(h=>h.slice(0,-1)); setObjects(prev); persist(prev); }
  function redo(){ if(future.length===0) return; const n=future[future.length-1]; setFuture(f=>f.slice(0,-1)); setHistory(h=>[...h, objects]); setObjects(n); persist(n); }

  function persist(next:any[]){
    const k = sessionStorage.getItem('synapse_key') || key;
    if(!k) return;
    fetch(`${API_BASE}/boards/${id}`, { method:'PUT', headers:{"X-API-Key":k,"Content-Type":"application/json"}, body: JSON.stringify({ objects: next }) }).catch(()=>{});
  }

  function addRect(){
    const o={ id: 'obj_'+Math.random().toString(36).slice(2,8), type:'rect', x: 100+Math.random()*400, y:100+Math.random()*300, w:120, h:80, z: objects.length };
    pushHistory([...objects, o]);
  }
  function addText(){
    const o={ id: 'obj_'+Math.random().toString(36).slice(2,8), type:'text', x:100, y:100, w:100, h:20, z:objects.length, text:'Hello Synapse' };
    pushHistory([...objects, o]);
  }

  return (
    <div>
      <h1>Board editor</h1>
      <p className="hint">Toolbar • Canvas • Layers • Inspector • Undo/Redo • Export • History drawer • Offline indicator</p>
      <div style={{display:'flex', gap:8, marginBottom:12}}>
        <button className="btn primary" onClick={addRect}>+ Rect</button>
        <button className="btn" onClick={addText}>+ Text</button>
        <button className="btn" onClick={undo} disabled={history.length===0}>Undo</button>
        <button className="btn" onClick={redo} disabled={future.length===0}>Redo</button>
        <button className="btn" onClick={()=>{ fetch(`${API_BASE}/exports`,{method:'POST',headers:{"X-API-Key":sessionStorage.getItem('synapse_key')||key,"Content-Type":"application/json"},body:JSON.stringify({resource_id:id,format:'svg'})}).then(r=>r.text()).then(t=>{ const blob=new Blob([t],{type:'image/svg+xml'}); const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download='board.svg'; a.click(); });}}>Export SVG</button>
      </div>
      <div style={{display:'grid', gridTemplateColumns:'1fr 240px', gap:16}}>
        <canvas ref={canvasRef} width={800} height={600} style={{border:'1px solid var(--border)', borderRadius:8, background:'#fff'}} onClick={e=>{
          const rect=canvasRef.current!.getBoundingClientRect();
          const x=e.clientX-rect.left, y=e.clientY-rect.top;
          const hit=[...objects].reverse().find(o=> x>=o.x && x<=o.x+o.w && y>=o.y && y<=o.y+o.h);
          setSelected(hit?hit.id:null);
        }} />
        <div>
          <div className="panel"><h3>Layers</h3><ul>{objects.map(o=> <li key={o.id} style={{fontWeight:selected===o.id?'bold':undefined, cursor:'pointer'}} onClick={()=>setSelected(o.id)}>{o.type} {o.id.slice(0,6)} z={o.z}</li>)}</ul></div>
          <div className="panel" style={{marginTop:12}}><h3>Inspector</h3>{selected ? (()=>{ const o=objects.find(x=>x.id===selected); if(!o) return <p>—</p>; return <div><p className="mono">{o.id}</p><p>x:{o.x} y:{o.y} w:{o.w} h:{o.h}</p><button className="btn" onClick={()=>{ pushHistory(objects.filter(x=>x.id!==selected)); setSelected(null);}}>Delete</button></div>;})() : <p className="hint">Select an object.</p>}</div>
          <div className="panel" style={{marginTop:12}}><h3>History</h3><button className="btn" onClick={async()=>{
            const k=sessionStorage.getItem('synapse_key')||key;
            const res=await fetch(`${API_BASE}/versions?resource_id=${id}`,{headers:{"X-API-Key":k}});
            const j=await res.json(); alert(JSON.stringify(j.data||[],null,2));
          }}>View versions</button><button className="btn" style={{marginLeft:8}} onClick={async()=>{
            const k=sessionStorage.getItem('synapse_key')||key;
            await fetch(`${API_BASE}/versions`,{method:'POST',headers:{"X-API-Key":k,"Content-Type":"application/json"},body:JSON.stringify({resource_id:id,name:'manual'})});
            alert('snapshot created');
          }}>Snapshot</button></div>
        </div>
      </div>
    </div>
  );
}
