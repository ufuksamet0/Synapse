"use client";
import { useState, useEffect } from "react";
import { API_BASE } from "../../lib/api";

export default function DocEditor({ params }: { params: { id: string } }) {
  const id = params.id;
  const [content, setContent] = useState("<p>Loading…</p>");
  const [key, setKey] = useState("");
  const [comments, setComments] = useState<any[]>([]);
  const [newComment, setNewComment] = useState("");

  useEffect(()=>{
    const k=sessionStorage.getItem('synapse_key')||'';
    setKey(k);
    if(!k) return;
    fetch(`${API_BASE}/documents/${id}`,{headers:{"X-API-Key":k}}).then(r=>r.json()).then(j=> setContent(j.content||'')).catch(()=>{});
    fetch(`${API_BASE}/comments?resource_id=${id}`,{headers:{"X-API-Key":k}}).then(r=>r.json()).then(j=> setComments(j.data||[])).catch(()=>{});
  },[id]);

  async function save(){
    const k=sessionStorage.getItem('synapse_key')||key;
    await fetch(`${API_BASE}/documents/${id}`,{method:'PUT',headers:{"X-API-Key":k,"Content-Type":"application/json"},body:JSON.stringify({content})});
    alert('saved (sanitized server-side)');
  }
  async function addComment(){
    const k=sessionStorage.getItem('synapse_key')||key;
    await fetch(`${API_BASE}/comments`,{method:'POST',headers:{"X-API-Key":k,"Content-Type":"application/json"},body:JSON.stringify({resource_id:id, text:newComment})});
    setNewComment("");
    const r=await fetch(`${API_BASE}/comments?resource_id=${id}`,{headers:{"X-API-Key":k}}).then(r=>r.json()); setComments(r.data||[]);
  }

  return (
    <div>
      <h1>Document editor</h1>
      <p className="hint">Outline • Comments • History • Export • Paste is sanitized.</p>
      <div style={{display:'grid', gridTemplateColumns:'1fr 280px', gap:16}}>
        <div>
          <div className="panel">
            <div contentEditable suppressContentEditableWarning onInput={e=> setContent((e.target as HTMLElement).innerHTML)} dangerouslySetInnerHTML={{__html: content}} style={{minHeight:300, outline:'none'}} />
          </div>
          <button className="btn primary" onClick={save} style={{marginTop:12}}>Save (sanitize)</button>
          <button className="btn" style={{marginLeft:8}} onClick={async()=>{
            const k=sessionStorage.getItem('synapse_key')||key;
            const res=await fetch(`${API_BASE}/versions`,{method:'POST',headers:{"X-API-Key":k,"Content-Type":"application/json"},body:JSON.stringify({resource_id:id})});
            alert(res.ok ? 'versioned' : 'failed');
          }}>Snapshot version</button>
        </div>
        <div>
          <div className="panel"><h3>Outline</h3><div dangerouslySetInnerHTML={{__html: content.match(/<h[1-3][^>]*>.*?<\/h[1-3]>/g)?.join('') || '<p class="hint">No headings</p>'}} /></div>
          <div className="panel" style={{marginTop:12}}><h3>Comments</h3>
            {comments.map(c=> <div key={c.id} style={{borderBottom:'1px solid var(--border)', padding:'8px 0'}}><p style={{margin:0}}>{c.text}</p><p className="hint">{c.orphan ? 'orphan' : ''} {c.resolved ? 'resolved' : 'open'} {c.mentions?.join(' ')}</p><button className="btn" onClick={async()=>{
              const k=sessionStorage.getItem('synapse_key')||key;
              await fetch(`${API_BASE}/comments/${c.id}/resolve`,{method:'POST',headers:{"X-API-Key":k}});
              const r=await fetch(`${API_BASE}/comments?resource_id=${id}`,{headers:{"X-API-Key":k}}).then(r=>r.json()); setComments(r.data||[]);
            }}>Resolve</button></div>)}
            <div style={{marginTop:8}}><input value={newComment} onChange={e=>setNewComment(e.target.value)} placeholder="Add comment @mention" style={{width:'100%', padding:8}} /><button className="btn primary" onClick={addComment} style={{marginTop:8}}>Post</button></div>
          </div>
        </div>
      </div>
    </div>
  );
}
