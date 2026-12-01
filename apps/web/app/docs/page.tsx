"use client";
import { useAccessKey } from "../_product/useAccessKey";
import { apiFetch } from "../_product/client";
import { useState, useEffect } from "react";
import { API_BASE } from "../../lib/api";
import { Badge, CommitField, Empty, ErrorPanel } from "../components/ui";

export default function DocsPage() {
  const [key,setKey]=useAccessKey();
  const [wsId,setWsId]=useState("");
  const [docs,setDocs]=useState<any[]>([]);
  const [error,setError]=useState<string|null>(null);
  const [name,setName]=useState("Untitled Doc");

  useEffect(()=>{
    const p=new URLSearchParams(window.location.search);
    if(p.get("ws")) setWsId(p.get("ws")!);
  },[]);

  async function load(k:string){
    setKey(k);
    if(!k) return;
    const q = wsId ? `?workspace_id=${wsId}` : "";
    const res=await apiFetch(`${API_BASE}/documents${q}`,{headers:{"X-API-Key":k}});
    if(!res.ok){ setError(`${res.status}`); return; }
    const j=await res.json();
    setDocs(j.data||[]);
  }

  async function create(e:React.FormEvent){
    e.preventDefault();
    const res=await apiFetch(`${API_BASE}/documents`,{method:'POST',headers:{"X-API-Key":key,"Content-Type":"application/json"},body:JSON.stringify({workspace_id:wsId,name,content:"<h1>Hello</h1><p>Start writing…</p>"})});
    if(!res.ok){ setError(`${res.status}`); return; }
    load(key);
  }

  return (
    <>
      <h1>Documents</h1>
      <p className="lede">Rich text: headings, lists, tables and embeds. Pasted HTML is sanitized server-side — scripts and handlers are stripped.</p>
      <CommitField id="apikey" type="password" label="API key" placeholder="sy_…" value={key} onCommit={load} hint="Applied on Enter/blur." />
      <div className="field"><label htmlFor="ws">Workspace ID</label><input id="ws" value={wsId} onChange={e=>setWsId(e.target.value)} placeholder="ws_…" /></div>
      {error && <ErrorPanel title="Documents unavailable" detail={error} />}
      {key && (
        <>
          <form onSubmit={create} className="panel">
            <h3>New document</h3>
            <div className="field"><label htmlFor="dname">Name</label><input id="dname" value={name} onChange={e=>setName(e.target.value)} /></div>
            <button className="btn primary" type="submit" disabled={!wsId}>Create document</button>
          </form>
          <h2>Documents</h2>
          {docs.length===0 ? <Empty>No documents yet.</Empty> : (
            <table><caption>Documents in this workspace.</caption><thead><tr><th scope="col">Name</th><th scope="col">ID</th><th scope="col">Open</th></tr></thead><tbody>
              {docs.map(d=> <tr key={d.id}><td>{d.name}</td><td className="mono">{d.id}</td><td><a className="btn" href={`/doc/${d.id}`}>Open</a></td></tr>)}
            </tbody></table>
          )}
        </>
      )}
    </>
  );
}
