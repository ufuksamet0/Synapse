'use client';
import { useEffect, useMemo, useState } from 'react';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import { IndexeddbPersistence } from 'y-indexeddb';
import { API_BASE,accessKey,apiFetch } from '../_product/client';
export function useCollaboration(id: string) {
 const document=useMemo(()=>new Y.Doc(),[id]);
 const [status,setStatus]=useState('Connecting…'),[error,setError]=useState(''),[writable,setWritable]=useState(false);
 useEffect(()=>{
  let provider:WebsocketProvider|undefined,cache:IndexeddbPersistence|undefined,disposed=false;
  const key=accessKey();
  if(!key){setStatus('Access key required');return;}
  const cacheKey='synapse:'+id+':'+key.slice(0,12),permissionKey=cacheKey+':permission';
  async function permissions(){
   try{
    const response=await apiFetch(API_BASE+'/resources/'+id+'/access');
    if(!response.ok){localStorage.removeItem(permissionKey);setWritable(false);throw new Error('Access unavailable ('+response.status+')');}
    const permission=await response.json();localStorage.setItem(permissionKey,JSON.stringify({write:Boolean(permission.write)}));return permission;
   }catch(e){
    // Offline edits use only a previously authorized local cache. Revocation is
    // enforced again by the server before any binary update can be accepted.
    const previous=localStorage.getItem(permissionKey);
    if(!navigator.onLine&&previous)return JSON.parse(previous);
    throw e;
   }
  }
  async function start(){
   try{
    const permission=await permissions();if(disposed)return;setWritable(permission.write);
    cache=new IndexeddbPersistence(cacheKey,document);await cache.whenSynced;if(disposed)return;
    const base=new URL(API_BASE,window.location.origin);base.protocol=base.protocol==='https:'?'wss:':'ws:';base.pathname=base.pathname.replace(/\/$/,'')+'/collaboration';
    provider=new WebsocketProvider(base.toString().replace(/\/$/,''),id,document,{params:{key}});
    provider.on('status',(event:{status:string})=>{if(disposed)return;setStatus(event.status==='connected'?'Connected':'Offline · changes saved on this device');if(event.status==='connected')void permissions().then(p=>{if(!disposed)setWritable(p.write);}).catch(e=>{if(!disposed)setError(String(e));});});
    provider.on('connection-close',(event:CloseEvent|null)=>{if(event?.code===1008){localStorage.removeItem(permissionKey);setWritable(false);setError('Access was revoked. Changes cannot be sent.');}});
   }catch(e){if(!disposed){setError(e instanceof Error?e.message:'Could not open the document');setStatus('Connection unavailable');}}
  }
  void start();
  return()=>{disposed=true;provider?.destroy();void cache?.destroy();};
 },[document,id]);
 return {document,status,error,writable};
}
