"use client";
import { useAccessKey } from "../_product/useAccessKey";
import { apiFetch } from "../_product/client";
import { useState } from "react";
import { API_BASE } from "../../lib/api";
import { CommitField, Empty, ErrorPanel } from "../components/ui";

export default function SettingsPage(){
  const [key,setKey]=useAccessKey();
  const [wsId,setWsId]=useState("");
  const [members,setMembers]=useState<any[]>([]);
  const [error,setError]=useState<string|null>(null);
  async function load(k:string){
    setKey(k);
    if(!k || !wsId) return;
    const res=await apiFetch(`${API_BASE}/workspaces/${wsId}/members`,{headers:{"X-API-Key":k}});
    if(!res.ok){ setError(`${res.status}`); return; }
    const j=await res.json(); setMembers(j.data||[]);
  }
  return (
    <>
      <h1>Settings</h1>
      <p className="lede">Membership and permissions — owners and admins manage, members write, viewers read.</p>
      <CommitField id="apikey" type="password" label="API key" placeholder="sy_…" value={key} onCommit={load} hint="Applied on Enter/blur." />
      <div className="field"><label htmlFor="ws">Workspace ID</label><input id="ws" value={wsId} onChange={e=>setWsId(e.target.value)} placeholder="ws_…" /><button className="btn" onClick={()=>load(key)} style={{marginTop:8}}>Load members</button></div>
      {error && <ErrorPanel title="Settings unavailable" detail={error} />}
      {members.length===0 ? <Empty>No members or not loaded.</Empty> : (
        <table><caption>Members in this workspace.</caption><thead><tr><th scope="col">Key</th><th scope="col">Role</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead><tbody>
          {members.map(m=> <tr key={m.keyId}><td className="mono">{m.keyId}</td><td>{m.role}</td><td>{m.status}</td><td>{m.status==='active' && <button className="btn" onClick={async()=>{
            const res=await apiFetch(`${API_BASE}/memberships/revoke`,{method:'POST',headers:{"X-API-Key":key,"Content-Type":"application/json"},body:JSON.stringify({ws_id:wsId,key_id:m.keyId})});
            alert(res.ok ? 'revoked' : await res.text());
            load(key);
          }}>Revoke</button>}</td></tr>)}
        </tbody></table>
      )}
    </>
  );
}
