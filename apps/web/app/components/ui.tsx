import type { ReactNode } from "react";
import { useState } from "react";
export function Badge({ value, tone }: { value: string; tone?: string }) {
  const t = tone || (["active","available","installed","succeeded","open"].includes(value) ? "ok" : ["failed","revoked","error","cancelled"].includes(value) ? "err" : "warn");
  return <span className={`badge ${t}`}>{value}</span>;
}
export function ErrorPanel({ title, detail }: { title: string; detail: string }) {
  return <div className="panel error" role="alert"><h3>{title}</h3><p>{detail}</p></div>;
}
export function Empty({ children }: { children: ReactNode }) { return <p className="empty">{children}</p>; }
export function CommitField({ id, label, hint, value, onCommit, placeholder, type="text"}:{id:string;label:string;hint:string;value:string;onCommit:(v:string)=>void;placeholder?:string;type?:string}) {
  const [draft,setDraft]=useState(value);
  return <div className="field"><label htmlFor={id}>{label}</label><input id={id} type={type} autoComplete="off" value={draft} placeholder={placeholder} onChange={e=>setDraft(e.target.value)} onBlur={()=>{if(draft.trim()!==value) onCommit(draft.trim());}} onKeyDown={e=>{if(e.key==='Enter')(e.target as HTMLInputElement).blur();}} aria-describedby={`${id}-hint`} /><p className="hint" id={`${id}-hint`}>{hint}</p></div>;
}
