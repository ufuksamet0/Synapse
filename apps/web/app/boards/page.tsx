"use client";
import { useAccessKey } from "../_product/useAccessKey";
import { apiFetch } from "../_product/client";
import { useState, useEffect } from "react";
import { API_BASE } from "../lib/api";
import { Badge, CommitField, Empty, ErrorPanel } from "../components/ui";

export default function BoardsPage() {
  const [key,setKey]=useAccessKey();
  const [wsId,setWsId]=useState("");
  const [boards,setBoards]=useState<any[]>([]);
  const [error,setError]=useState<string|null>(null);
  const [name,setName]=useState("Untitled Board");

  useEffect(()=>{
    const p=new URLSearchParams(window.location.search);
    if(p.get("ws")) setWsId(p.get("ws")!);
  },[]);

  async function load(k:string){
    setKey(k);
    if(!k) return;
    // if ws in url, load that workspace's boards
    const q = wsId ? `?workspace_id=${wsId}` : "";
    const res=await apiFetch(`${API_BASE}/boards${q}`,{headers:{"X-API-Key":k}});
    if(!res.ok){ setError(`${res.status}: ${(await res.json().catch(()=>({}))).detail || res.statusText}`); return; }
    const j=await res.json();
    setBoards(j.data||[]);
  }

  async function create(e:React.FormEvent){
    e.preventDefault();
    const res=await apiFetch(`${API_BASE}/boards`,{method:'POST',headers:{"X-API-Key":key,"Content-Type":"application/json"},body:JSON.stringify({workspace_id:wsId,name,objects:[]})});
    if(!res.ok){ setError(`${res.status}: ${(await res.json()).detail}`); return; }
    load(key);
  }

  return (
    <>
      <h1>Boards</h1>
      <p className="lede">Typed objects with stable IDs, geometry, z-order and grouping. Canvas2D renderer — selection, snapping, zoom, undo/redo.</p>
      <CommitField id="apikey" type="password" label="API key" placeholder="sy_…" value={key} onCommit={load} hint="Applied on Enter/blur." />
      <div className="field"><label htmlFor="ws">Workspace ID</label><input id="ws" value={wsId} onChange={e=>setWsId(e.target.value)} placeholder="ws_…" /><p className="hint">Boards are scoped to a workspace for permission checks.</p></div>
      {error && <ErrorPanel title="Boards unavailable" detail={error} />}
      {!key && <Empty>Enter an API key.</Empty>}
      {key && (
        <>
          <form onSubmit={create} className="panel">
            <h3>New board</h3>
            <div className="field"><label htmlFor="bname">Name</label><input id="bname" value={name} onChange={e=>setName(e.target.value)} /></div>
            <button className="btn primary" type="submit" disabled={!wsId}>Create board</button>
          </form>
          <h2>Boards</h2>
          {boards.length===0 ? <Empty>No boards yet.</Empty> : (
            <table><caption>Boards in this workspace.</caption><thead><tr><th scope="col">Name</th><th scope="col">ID</th><th scope="col">Actions</th></tr></thead><tbody>
              {boards.map(b=> <tr key={b.id}><td>{b.name}</td><td className="mono">{b.id}</td><td><a className="btn" href={`/board/${b.id}`}>Open editor</a></td></tr>)}
            </tbody></table>
          )}
        </>
      )}
    </>
  );
}
