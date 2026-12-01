'use client';
import { useParams } from 'next/navigation';
import { useEffect,useState } from 'react';
import { useEditor,EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Collaboration from '@tiptap/extension-collaboration';
import { useCollaboration } from '../../lib/useCollaboration';
import { API_BASE,apiFetch,request } from '../../_product/client';
export default function DocEditor(){
 const {id}=useParams<{id:string}>();
 const {document,status,error,writable}=useCollaboration(id);
 const [comments,setComments]=useState<any[]>([]),[comment,setComment]=useState(''),[notice,setNotice]=useState(''),[actionError,setActionError]=useState('');
 const editor=useEditor({extensions:[StarterKit.configure({undoRedo:false}),Collaboration.configure({document})],editable:writable,immediatelyRender:false,editorProps:{attributes:{'aria-label':'Collaborative document','class':'synapse-document'}}},[document]);
 useEffect(()=>{editor?.setEditable(writable);},[editor,writable]);
 async function loadComments(){try{const result=await request('/comments?resource_id='+id);setComments(result.data||[]);}catch(e){setActionError(e instanceof Error?e.message:'Comments unavailable');}}
 useEffect(()=>{void loadComments();},[id]);
 async function snapshot(){try{await request('/versions',{resource_id:id});setNotice('Version saved.');}catch(e){setActionError(e instanceof Error?e.message:'Could not save version');}}
 async function exportPDF(){try{const response=await apiFetch(API_BASE+'/exports',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({resource_id:id,format:'pdf'})});if(!response.ok)throw new Error('Export failed');const url=URL.createObjectURL(await response.blob());const link=documentRef().createElement('a');link.href=url;link.download='document.pdf';link.click();URL.revokeObjectURL(url);}catch(e){setActionError(e instanceof Error?e.message:'Export failed');}}
 function documentRef(){return window.document;}
 return <section><h1>Document</h1><p role="status">{status}{!writable?' · Read only':''}</p>{(error||actionError)&&<p role="alert">{error||actionError}</p>}{notice&&<p role="status">{notice}</p>}
  <div style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:12}}>
   <button className="btn" disabled={!writable} aria-pressed={editor?.isActive('bold')} onClick={()=>editor?.chain().focus().toggleBold().run()}>Bold</button>
   <button className="btn" disabled={!writable} onClick={()=>editor?.chain().focus().toggleItalic().run()}>Italic</button>
   <button className="btn" disabled={!writable} onClick={()=>editor?.chain().focus().toggleHeading({level:2}).run()}>Heading</button>
   <button className="btn" disabled={!writable} onClick={()=>editor?.chain().focus().toggleBulletList().run()}>List</button>
   <button className="btn" disabled={!writable} onClick={()=>editor?.chain().focus().undo().run()}>Undo</button>
   <button className="btn" disabled={!writable} onClick={()=>editor?.chain().focus().redo().run()}>Redo</button>
   <button className="btn" disabled={!writable} onClick={snapshot}>Save version</button>
   <button className="btn" onClick={exportPDF}>Export PDF</button>
  </div>
  <EditorContent editor={editor}/>
  <section className="product-form"><h2>Comments</h2>{comments.length===0?<p>No comments yet.</p>:comments.map(item=><article key={item.id}><p>{item.text}</p><small>{item.resolved?'Resolved':'Open'}</small>{writable&&!item.resolved&&<button onClick={async()=>{try{await request('/comments/'+item.id+'/resolve',{});await loadComments();}catch(e){setActionError(e instanceof Error?e.message:'Could not resolve comment');}}}>Resolve</button>}</article>)}<form onSubmit={async e=>{e.preventDefault();try{await request('/comments',{resource_id:id,text:comment});setComment('');await loadComments();}catch(e){setActionError(e instanceof Error?e.message:'Could not add comment');}}}><label>New comment<textarea value={comment} onChange={e=>setComment(e.target.value)} required maxLength={2000}/></label><button disabled={!writable||!comment.trim()}>Post comment</button></form></section>
 </section>;
}
