import type { PhraseProject } from "../core/phrases.ts";
import { isPhrase,parseDocument,serializeDocument } from "../core/project.ts";

export type Version={json:string;logic:boolean;time:number};
export type Draft={key:string;revision:string;label:string;current:Version;previous?:Version};
export type Handle={key:string;revision?:string};
const storeName="drafts";
let database:Promise<IDBDatabase>|undefined;
function open(){
  if(!database){
    database=new Promise<IDBDatabase>((ok,fail)=>{
      const request=indexedDB.open("org.scriptureflow.projects",1);
      request.onupgradeneeded=()=>request.result.createObjectStore(storeName,{keyPath:"key"});
      request.onerror=()=>fail(request.error);
      request.onblocked=()=>fail(Error("blocked"));
      request.onsuccess=()=>{
        request.result.onversionchange=()=>{request.result.close();database=undefined;};
        ok(request.result);
      };
    });
    database.catch(()=>{database=undefined;});
  }
  return database;
}

export function readVersion(version:Version){
  if(typeof version?.logic!=="boolean" || !Number.isFinite(version.time) || typeof version.json!=="string")throw Error("version");
  const p=parseDocument(version.json);
  if(!isPhrase(p))throw Error("unsupported");
  return p;
}
export function snapshot(p:PhraseProject,logic:boolean):Version{
  return {json:serializeDocument(p),logic,time:Date.now()};
}
export function advance(current:Draft|undefined,h:Handle,value:Version){
  const conflict=current?.revision!==h.revision;
  const before=conflict?undefined:current;
  if(before && before.current.json===value.json && before.current.logic===value.logic)return {draft:before,conflict};
  const draft:Draft={
    key:conflict?crypto.randomUUID():h.key,revision:crypto.randomUUID(),
    label:before?.label??"",current:value,previous:before?.current
  };
  return {draft,conflict};
}

export async function allDrafts(){
  const db=await open();
  return new Promise<Draft[]>((ok,fail)=>{
    const tx=db.transaction(storeName);
    const req=tx.objectStore(storeName).getAll();
    tx.onabort=()=>fail(tx.error);
    tx.oncomplete=()=>ok((req.result as Draft[]).filter(d=>typeof d?.key==="string"&&
      typeof d.revision==="string"&&typeof d.label==="string").sort((a,b)=>(b.current?.time||0)-(a.current?.time||0)));
  });
}

// Read and compare the revision in the same transaction as the update.
async function update<T>(key:string,fn:(old:Draft|undefined,store:IDBObjectStore)=>T){
  const db=await open();
  return new Promise<T>((ok,fail)=>{
    const tx=db.transaction(storeName,"readwrite");
    const store=tx.objectStore(storeName);
    let result:T;
    const req=store.get(key);
    req.onsuccess=()=>{
      try{result=fn(req.result,store);}
      catch(err){tx.abort();fail(err);}
    };
    tx.onabort=()=>fail(tx.error);
    tx.oncomplete=()=>ok(result);
  });
}
export function saveDraft(h:Handle,v:Version){
  return update(h.key,(old,store)=>{
    const r=advance(old,h,v);
    if(r.draft!==old){
      if(r.conflict||!old)store.add(r.draft);
      else store.put(r.draft);
    }
    return r;
  });
}
export function manage(d:Draft,label?:string){
  return update(d.key,(old,store)=>{
    if(!old||old.revision!==d.revision)throw Error("changed");
    if(label===undefined)store.delete(d.key);
    else store.put({...old,label:label.trim().slice(0,120),revision:crypto.randomUUID()});
  });
}
export function copyDraft(v:Version,label:string){
  const p=readVersion(v);
  const id=crypto.randomUUID();
  const value=snapshot({...p,id,updatedAt:new Date().toISOString()},v.logic);
  const draft={key:id,label:label.slice(0,120),revision:crypto.randomUUID(),current:value};
  return update(id,(_,store)=>{store.add(draft);return draft;});
}
