import {useEffect,useLayoutEffect,useRef,useState} from "react";
import {allDrafts,copyDraft,manage,readVersion,saveDraft,snapshot,type Draft,type Handle,type Version} from "../persistence/drafts.ts";
import type {PhraseProject} from "../core/phrases.ts";
import {saveProject} from "../persistence/files.ts";

type Channel={handle:Handle;queue:Promise<void>;project?:PhraseProject;fork?:boolean;latest?:PhraseProject};
const channel=(d?:Draft):Channel=>({handle:d?{key:d.key,revision:d.revision}:{key:crypto.randomUUID()},queue:Promise.resolve()});
type Status="idle"|"writing"|"stored"|"fork"|"error";
const preference="scriptureflow.local-drafts.v1";
export function useDrafts(project:PhraseProject|undefined,logic:boolean,dirty:boolean){
  const [enabled,toggle]=useState(()=>{try{return localStorage.getItem(preference)!=="off";}catch{return false;}});
  const [last,setStatus]=useState<Status>("idle");
  const [records,setRecords]=useState<Draft[]>([]);
  const [failed,setFailed]=useState(false);
  const ref=useRef<Channel|null>(null);
  if(!ref.current)ref.current=channel();
  const slot=ref.current;
  const count=useRef(0);
  async function refresh(){
    const seq=++count.current;
    try{
      const items=await allDrafts();
      if(seq===count.current){setRecords(items);setFailed(false);}
    }catch{if(seq===count.current)setFailed(true);}
  }
  useEffect(()=>{void refresh();window.addEventListener("focus",refresh);return ()=>window.removeEventListener("focus",refresh);},[]);
  function store(p:PhraseProject,mode:boolean){
    slot.latest=p;
    if(slot===ref.current)setStatus("writing");
    slot.queue=slot.queue.then(async()=>{
      const {draft,conflict}=await saveDraft(slot.handle,snapshot(p,mode));
      slot.handle={key:draft.key,revision:draft.revision};
      slot.project=p;
      if(conflict)slot.fork=true;
      if(slot===ref.current && p===slot.latest)setStatus(slot.fork?"fork":"stored");
      void refresh();
    }).catch(()=>{if(slot===ref.current)setStatus("error");});
    return slot.queue;
  }
  const active=!!project && (dirty||!!slot.latest||!!slot.handle.revision);
  const status:Status=!active?"idle":slot.latest===project?last:enabled?"writing":"idle";
  function flush(){
    if(enabled&&project&&active&&slot.latest!==project)return store(project,logic);
    return slot.queue;
  }
  useEffect(()=>{
    if(!enabled||!active||!project)return;
    if(slot.latest===project){if(slot.project===project)setStatus(slot.fork?"fork":"stored");return;}
    const timer=setTimeout(flush,350);
    const save=()=>{if(document.visibilityState==="hidden")void flush();};
    window.addEventListener("pagehide",flush);
    document.addEventListener("visibilitychange",save);
    return ()=>{
      clearTimeout(timer);window.removeEventListener("pagehide",flush);
      document.removeEventListener("visibilitychange",save);
    };
  },[project,enabled,active,slot,logic]);
  function attach(d?:Draft,p?:PhraseProject){
    void flush();
    const c=channel(d);
    if(d){c.project=p;c.latest=p;}
    ref.current=c;
    setStatus(d?"stored":"idle");
  }
  function setEnabled(value:boolean){
    toggle(value);
    try{localStorage.setItem(preference,value?"on":"off");}catch{setFailed(true);}
  }
  return {status,failed,enabled,setEnabled,records,refresh,attach,flush,
    key:slot.handle.key,save:()=>project&&store(project,logic)};
}
type Props={zh:boolean;library:ReturnType<typeof useDrafts>;current?:PhraseProject;
  onOpen:(d:Draft)=>void;close:()=>void};
export function DraftLibrary({zh,library:l,current,onOpen,close}:Props){
  const t=(a:string,b:string)=>zh?a:b;
  const ref=useRef<HTMLDialogElement>(null);
  const [filter,setFilter]=useState("");
  const [edit,setEdit]=useState("");
  const [trash,setTrash]=useState("");
  const [label,setLabel]=useState("");
  const [wait,setWait]=useState(false);
  const [message,setMessage]=useState("");
  useLayoutEffect(()=>{
    const el=ref.current!;
    el.showModal();
    void l.flush().then(l.refresh);
    return ()=>el.close();
  },[]);
  function safe(v?:Version){
    try{return v?readVersion(v):null;}catch{return null;}
  }
  async function run(fn:()=>Promise<unknown>){
    setWait(true);setMessage("");
    try{await fn();setTrash("");setEdit("");}
    catch{setMessage(t("操作未完成，记录可能已改变。请检查本机存储。","Action failed. Check local storage or a changed record."));}
    finally{await l.refresh();setWait(false);}
  }
  const items=l.records.filter(d=>(d.label+" "+(safe(d.current)?.title??"")).toLowerCase().includes(filter.toLowerCase()));
  const saving=wait||l.status==="writing";
  return <dialog ref={ref} className="sf-window library-window" aria-labelledby="library-title" onCancel={close}
    onKeyDown={e=>e.stopPropagation()}>
    <section className="sf-heading">
      <h2 id="library-title">{t("本机项目","Local projects")} · {l.records.length}</h2>
      <span className="spacer"/><button className="dismiss" onClick={close}>{t("关闭","Close")} ×</button>
    </section>
    <section className="shelf-actions">
      <label><input type="checkbox" checked={l.enabled} onChange={e=>l.setEnabled(e.target.checked)}/>{t("编辑时自动保存","Autosave edits")}</label>
      {current&&<button className="store-now" disabled={saving} onClick={()=>run(async()=>{await l.save();})}>{t("立即保存到本机","Save here now")}</button>}
    </section>
    <p className="sf-help">{t("本机草稿保存在当前浏览器或应用中。清除数据、移动网页文件或更换设备可能无法恢复，请另存 .sflow 副本。","Drafts belong to this browser or app. Clearing storage, moving the HTML or changing devices may make them unavailable. Keep a .sflow backup.")}</p>
    <input className="sf-search" type="search" aria-label={t("搜索项目","Find projects")} placeholder={t("搜索名称或经文出处","Search by name or passage")} value={filter} onChange={e=>setFilter(e.target.value)}/>
    <p role="status" className="sf-error">{l.failed||l.status==="error"?t("本机存储失败，请下载副本。","Storage unavailable. Save a copy."):message}</p>
    {!items.length&&<p className="sf-empty">{filter?t("没有匹配项目","No matches"):t("还没有本机草稿。选经后开始编辑，草稿会显示在这里。","No drafts yet. Start editing a passage to see it here.")}</p>}
    {items.map(d=>{
      const p=safe(d.current),prev=safe(d.previous);
      const name=d.label||p?.title||t("无法读取","Unreadable");
      const opened=l.key===d.key;
      const time=(v:Version)=>new Date(v.time).toLocaleString(zh?"zh-CN":"en");
      return <section className="sf-entry" key={d.key}>
        <section className="sf-entry-title">
          <button className="resume" disabled={saving||!p||opened} onClick={()=>onOpen(d)}>{name}</button>
          {opened&&<b>{t("正在编辑","In use")}</b>}
        </section>
        <small>{p?time(d.current)+" · "+p.sources.length+t(" 栏"," columns")+" · "+(d.current.logic?t("逻辑分析","Logic"):t("短语分析","Phrases")):""}
          {p&&d.label?" · "+p.title:""}</small>
        {trash===d.key?<section className="sf-row">
          <span>{t("删除本机草稿及上一版？","Delete this draft and its previous version?")}</span>
          <button onClick={()=>setTrash("")}>{t("取消","Cancel")}</button>
          <button disabled={saving} className="danger" onClick={()=>run(()=>manage(d))}>{t("确认删除","Delete now")}</button></section>:
          edit===d.key?<form className="sf-row" onSubmit={e=>{e.preventDefault();void run(()=>manage(d,label));}}>
            <input aria-label={t("库内名称","Library label")} maxLength={120} value={label} onChange={e=>setLabel(e.target.value)}/>
            <button type="button" onClick={()=>setEdit("")}>{t("取消","Cancel")}</button>
            <button disabled={saving} type="submit">{t("保存库内名称","Save label")}</button>
          </form>:<section className="sf-row">
            {!opened&&<button disabled={!p||saving} onClick={()=>onOpen(d)}>{t("打开","Open")}</button>}
            <button disabled={saving||!p} onClick={()=>run(()=>saveProject(p!))}>{t("另存副本","Save copy")}</button>
            <button disabled={saving||!p} onClick={()=>run(()=>copyDraft(d.current,t("副本 · ","Copy · ")+name))}>{t("复制","Duplicate")}</button>
            {!opened&&<button disabled={saving} onClick={()=>{setEdit(d.key);setLabel(name);}}>{t("改库内名称","Rename label")}</button>}
            {prev&&d.previous&&<button className="recover" title={time(d.previous)} disabled={saving}
              onClick={()=>run(async()=>{const copy=await copyDraft(d.previous!,t("恢复 · ","Recovered · ")+name);setFilter("");onOpen(copy);})}>{t("恢复上一版为副本","Recover previous as copy")}</button>}
            {!opened&&<button disabled={saving} className="danger" onClick={()=>setTrash(d.key)}>{t("删除","Delete")}</button>}
          </section>}
      </section>;
    })}
  </dialog>;
}
