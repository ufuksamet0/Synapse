"use client";
import { useAccessKey } from "./_product/useAccessKey";
import { apiFetch } from "./_product/client";
import { useState } from "react";
import { API_BASE } from "../lib/api";
import { Badge, CommitField, Empty, ErrorPanel } from "./components/ui";

export default function WorkspacePage() {
  const [key, setKey] = useAccessKey();
  const [workspaces, setWorkspaces] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("Studio");
  const [inviteWs, setInviteWs] = useState("");
  const [offline, setOffline] = useState(false);

  async function load(k: string) {
    setKey(k);
    if (!k) return;
    setError(null);
    try {
      const res = await apiFetch(`${API_BASE}/workspaces`, { headers: { "X-API-Key": k } });
      if (!res.ok) { setError(`${res.status}: ${(await res.json().catch(()=>({}))).detail || res.statusText}`); return; }
      const j = await res.json();
      setWorkspaces(j.data || []);
      // listen to offline
      window.addEventListener('offline', () => setOffline(true));
      window.addEventListener('online', () => setOffline(false));
      setOffline(!navigator.onLine);
    } catch(e){ setError(String(e)); }
  }

  async function createWs(e: React.FormEvent) {
    e.preventDefault();
    const res = await apiFetch(`${API_BASE}/workspaces`, { method: 'POST', headers: { "X-API-Key": key, "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
    if (!res.ok) { setError(`${res.status}: ${(await res.json()).detail}`); return; }
    load(key);
  }

  async function invite() {
    const res = await apiFetch(`${API_BASE}/invitations`, { method:'POST', headers:{"X-API-Key":key,"Content-Type":"application/json"}, body: JSON.stringify({ ws_id: inviteWs, role: 'member'})});
    const j = await res.json().catch(()=>({}));
    alert(res.ok ? `Invite token: ${j.token}` : `Failed: ${j.detail}`);
  }

  return (
    <>
      <h1>Workspace home</h1>
      <p className="lede">Create a workspace, invite members, open boards and documents. Offline edits sync on reconnect; revoked writers are blocked.</p>
      {offline && <div className="panel error" role="status"><h3>Offline</h3><p>Edits are queued in IndexedDB — they merge when you reconnect. Revoked access will not upload.</p></div>}
      <CommitField id="apikey" type="password" label="API key" placeholder="sy_…" value={key} onCommit={load} hint="Applied on Enter/blur. Stored in this tab's session. Bootstrap with POST /keys." />
      {error && <ErrorPanel title="Workspace unavailable" detail={error} />}
      {!key && <Empty>Enter an API key to list workspaces.</Empty>}
      {key && (
        <>
          <form onSubmit={createWs} className="panel" style={{marginTop:16}}>
            <h2 style={{marginTop:0}}>New workspace</h2>
            <div className="field"><label htmlFor="wsname">Name</label><input id="wsname" value={name} onChange={e=>setName(e.target.value)} maxLength={128} required /></div>
            <button className="btn primary" type="submit">Create workspace</button>
          </form>
          <h2>Your workspaces</h2>
          {workspaces.length===0 ? <Empty>No workspaces — create one above.</Empty> : (
            <table><caption>Workspaces you belong to.</caption><thead><tr><th scope="col">Name</th><th scope="col">ID</th><th scope="col">Created</th></tr></thead><tbody>
              {workspaces.map(w=> <tr key={w.id}><td><a href={`/boards?ws=${w.id}`}>{w.name}</a></td><td className="mono">{w.id}</td><td className="mono">{new Date(w.createdAt).toLocaleString()}</td></tr>)}
            </tbody></table>
          )}
          <div className="panel" style={{marginTop:16}}>
            <h3>Invite member</h3>
            <div className="field"><label htmlFor="inviteWs">Workspace ID</label><input id="inviteWs" value={inviteWs} onChange={e=>setInviteWs(e.target.value)} placeholder="ws_…" /></div>
            <button className="btn" onClick={invite}>Create invite</button>
            <p className="hint">Share the token with the invitee: they POST /invitations/accept.</p>
          </div>
        </>
      )}
    </>
  );
}
