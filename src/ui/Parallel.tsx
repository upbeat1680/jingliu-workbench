import {useLayoutEffect,useRef,useState} from "react";
import {alignedText,type ParallelOp} from "../core/parallel.ts";
import {sourceOffset} from "../core/editor.ts";
import {citation,editionName} from "../core/scripture.ts";
import type {Alignment,LogicAnalysis,Source} from "../core/model.ts";
import {sliceUnit,type Language,type PhraseProject} from "../core/phrases.ts";

const version=(src:Source)=>editionName(src.id as Language);
const ref=(src:Source,c:Alignment)=>c.spans.length?
  citation(src.verses[c.spans[0].verseIndex].ref,src.verses[c.spans.at(-1)!.verseIndex].ref):"—";
const font=(src:Source,size:number)=>({fontSize:size*(src.id==="he"?22:src.id==="el"?19:18)/18,
  lineHeight:src.id==="he"?1.9:1.65});

type Common={src:Source;cell:Alignment;zh:boolean;size:number};
export function ParallelCell({src,cell,zh,size,col,start,open}:Common&{col:number;start:number;open:()=>void}){
  const n=cell.unitIds.length;
  const status=cell.confirmed?(zh?"已确认":"Confirmed"):(zh?"待核对":"Review");
  const rows=n>1?(zh?"跨 "+n+" 行":n+" rows"):"";
  const text=alignedText(src,cell.spans);
  return <button className="aligned" data-lang={src.id} data-unit={cell.unitIds[0]} data-confirmed={cell.confirmed}
    style={{gridColumn:col,gridRow:(start+1)+" / span "+n}} onClick={open}
    title={zh?"点击核对或调整对齐":"Review or adjust alignment"}>
    <small dir="ltr"><b>{version(src)}</b> {ref(src,cell)} {rows}
      <em>{cell.confirmed?"✓ ":""}{status}</em></small>
    <span dir={src.direction} lang={src.id} style={font(src,size)}>{text||(zh?"空位":"Empty")}</span>
  </button>;
}
export function AlignmentDialog({src,cell,zh,size,project,a,names,close,apply,next}:Common&{
  project:PhraseProject;a:LogicAnalysis; names:string[];close:()=>void;next?():void;apply:(op:ParallelOp)=>boolean;
}){
  const msg=(x:string,y:string)=>zh?x:y;
  const modal=useRef<HTMLDialogElement>(null);
  const text=useRef<HTMLTextAreaElement>(null);
  const [after,setAfter]=useState(1);
  const [error,setError]=useState("");
  const [removing,setRemoving]=useState(false);
  const lang=src.id,unit=cell.unitIds[0],count=cell.unitIds.length;
  const start=a.units.findIndex(u=>u.id===unit);
  const rows=a.units.slice(start,start+count);
  const source=project.sources[0];
  const content=alignedText(src,cell.spans);
  const hasNext=start+count<a.units.length;
  useLayoutEffect(()=>{
    const el=modal.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  function commit(op:ParallelOp){
    if(apply(op))close();
    else setError(msg("未能应用。请检查字符边界及项目大小。","Check character boundaries and file size."));
  }
  function split(offset?:number){
    const el=text.current!;
    if(offset===undefined && el.selectionStart!==el.selectionEnd){
      setError(msg("请单击放置光标，不要选中一段文字。","Place a caret without selecting text."));return;
    }
    commit({type:"splitCell",lang,unit,after,offset:offset??sourceOffset(content,el.selectionStart)});
  }
  return <dialog className="alignment-dialog" ref={modal} aria-labelledby="alignment-title"
    onCancel={close} onKeyDown={e=>{e.stopPropagation();if((e.ctrlKey||e.metaKey)&&["s","o"].includes(e.key.toLowerCase()))e.preventDefault();}}>
    <h2 id="alignment-title">{msg("核对译文","Align text")} · {version(src)} {ref(src,cell)}</h2>
    {removing?<section>
      <p>{msg("从项目移除整列及其人工对齐记录？可以撤销。","Remove this entire column and its alignments? You can undo this.")}</p>
      <section className="align-actions"><button onClick={()=>setRemoving(false)}>{msg("取消","Cancel")}</button>
        <button className="remove-column" onClick={()=>commit({type:"removeColumn",lang})}>{msg("移除整列","Remove column")}</button></section>
    </section>:<>
      <section className="align-reference">
        {rows.map((u,i)=><p key={u.id} data-cut={count>1&&i===after}>
          <b>{names[start+i]}</b><bdi lang={source.id} dir={source.direction}>{sliceUnit(project,u)}</bdi>
        </p>)}
      </section>
      {count>1&&<label>{msg("分界位置","Split after")}
        <select className="align-after" value={after} onChange={e=>setAfter(Number(e.target.value))}>
          {rows.slice(0,-1).map((u,i)=><option key={u.id} value={i+1}>{names[start+i]} / {names[start+i+1]}</option>)}
        </select></label>}
      <p className="align-tip">{count>1?msg("在下方译文中单击断点，再点「按光标分开」。","Place a caret in the translation, then split."):
        msg("需要调整分界时，先与下方译文合成一个跨行单元，再点它重新分开。","To move a boundary, join with the cell below, then open the combined cell to split it.")}</p>
      <textarea aria-label={msg("对照经文","Translation")} ref={text} value={content} dir={src.direction} lang={lang}
        aria-readonly="true" inputMode="none" spellCheck="false" rows={4} style={font(src,size)}
        onChange={()=>{}} onBeforeInput={e=>e.preventDefault()} onPaste={e=>e.preventDefault()} onCut={e=>e.preventDefault()}
        onKeyDown={e=>{if(e.key==="Enter"&&count>1){e.preventDefault();split();}}}/>
      <section className="align-actions">
        {count>1&&<>
          <button className="split-cell" onClick={()=>split()}>{msg("按光标分开","Split at caret")}</button>
          <button className="empty-top" onClick={()=>split(0)}>{msg("上方留空","Blank above")}</button>
          <button className="empty-bottom" onClick={()=>split(content.length)}>{msg("下方留空","Blank below")}</button>
        </>}
        {hasNext&&<button className="join-cells" onClick={()=>commit({type:"joinCells",unit,lang})}>{msg("与下方译文合并","Join with cell below")}</button>}
      </section>
      <p className="align-error" role="alert">{error}</p>
      <section className="align-actions last">
        <button className="remove-column" onClick={()=>setRemoving(true)}>{msg("移除整列…","Remove column…")}</button>
        <span className="spacer"/>
        <button onClick={close}>{msg("取消","Cancel")}</button>
        {!cell.confirmed&&next&&<button className="confirm-next" onClick={()=>{
          if(apply({type:"confirmCell",lang,unit,confirmed:true}))next();
          else setError(msg("未能确认，请检查文件大小。","Could not confirm. Check the file size."));
        }}>{msg("确认并继续","Confirm & next")} →</button>}
        <button className="primary confirm-cell" onClick={()=>commit({type:"confirmCell",lang,unit,confirmed:!cell.confirmed})}>
          {cell.confirmed?msg("标为待核对","Mark for review"):msg("确认对齐","Confirm")}</button>
      </section>
    </>}
  </dialog>;
}
