import { useRef,useState, type PointerEvent } from "react";
import type { Anchor, ArrowKind } from "../core/model.ts";
import { wordRuns } from "../core/words.ts";
import { phraseLabels } from "../i18n/phrasing.ts";

type GestureProps = {
  ui:"zh"|"en"; id:string; rtl:boolean; level:number; disabled:boolean;batch:boolean;linked:boolean;
  gap:number;space:(delta:number)=>void;
  select:()=>void; disarm:()=>void; merge?:()=>void; menu:(box:DOMRect,keyboard:boolean)=>void;
  preview:(level:number|null)=>void; move:(level:number)=>void; activate:(extend:boolean,range:boolean)=>void;
};
export function PhraseGrip({gap,space,ui,id,rtl,level,disabled,batch,linked,preview,move,activate,select,disarm,merge,menu}:GestureProps) {
  const state=useRef<{x:number;y:number;axis?:'x'|'y';space?:number;join?:boolean;pointer:number;level:number;step:number;at:number;drag:boolean}|null>(null);
  const [armed,arm]=useState(false);
  const [spacing,previewGap]=useState(0);
  const [joining,join]=useState(false);
  const suppress=useRef(false);
  const t=phraseLabels[ui];
  function start(e:PointerEvent<HTMLButtonElement>) {
    if (!e.isPrimary || e.button!==0 || disabled) return;
    const step=parseFloat(getComputedStyle(e.currentTarget).getPropertyValue("--indent"))||44;
    state.current={x:e.clientX,y:e.clientY,pointer:e.pointerId,level,step,at:level,drag:false};
    suppress.current=false;
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function update(e:PointerEvent<HTMLButtonElement>) {
    const current=state.current;
    if(!current || current.pointer!==e.pointerId)return;
    const dx=(e.clientX-current.x)*(rtl?-1:1);
    const dy=e.clientY-current.y;
    if (!current.drag && Math.max(Math.abs(dx),Math.abs(dy))<6) return;
    current.drag=true;
    if(armed){arm(false);disarm();}
    // A diagonal move toward a less indented previous handle is still up.
    // Keep the chosen axis locked after leaving the initial dead zone.
    current.axis??=(-dy>=Math.abs(dx)*.72||Math.abs(dy)>Math.abs(dx))?"y":"x";
    if(current.axis==="y"){
      const previous=e.currentTarget.closest(".phrase-row")?.previousElementSibling;
      const over=document.elementFromPoint(e.clientX,e.clientY);
      const inside=e.currentTarget.closest(".phrase-view")?.contains(over);
      current.space=inside&&!batch&&Math.abs(dx)<Math.max(22,Math.abs(dy))?
        (dy>=25&&gap<4?1:dy<=-25&&gap>0?-1:0):0;
      previewGap(current.space);
      current.join=!gap&&!!merge&&dy< -18&&!!previous?.matches(".phrase-row")&&
        (!!previous.contains(over)||!!over?.closest(".dependency-lines")&&
          e.clientY>=previous.getBoundingClientRect().top&&e.clientY<previous.getBoundingClientRect().bottom);
      join(current.join);
      return;
    }
    const bounds=e.currentTarget.closest(".phrase-view")?.getBoundingClientRect();
    if(bounds&&(e.clientX<bounds.left||e.clientX>=bounds.right||e.clientY<bounds.top||e.clientY>=bounds.bottom)){
      current.at=current.level;
      preview(null);
      return;
    }
    const steps=Math.sign(dx)*Math.floor(Math.abs(dx)/current.step+0.5);
    const next=Math.min(32,Math.max(0,current.level+steps));
    current.at=next;
    preview(next);
  }
  function cancel() {
    if (!state.current)return;
    if(state.current.drag)suppress.current=true;
    state.current=null;
    previewGap(0);join(false);preview(null);
  }
  const hint=linked?(ui==="zh"?"请先解除本行依附关系":"Detach this line and its dependents first"):
    (ui==="zh"?"松开合并到上一行 · Esc 取消":"Release to merge up · Esc cancels");
  const gapHint=spacing>0?(ui==="zh"?"松开增加一行留白":"Release to add space above"):
    (ui==="zh"?"松开减少一行留白":"Release to remove space above");
  return <>{spacing!==0&&<span className="join-tip gap-tip" role="status">{gapHint}</span>}
    {joining&&<span role="status" className="join-tip" data-blocked={linked}>{hint}</span>}
    <button type="button" className="grip" data-grip={id} disabled={disabled}
    data-armed={armed} data-joining={joining} aria-haspopup="dialog" onBlur={()=>{arm(false);disarm();}}
    title={t.grip} aria-label={t.grip} onPointerDown={start} onPointerMove={update}
    onPointerCancel={cancel} onLostPointerCapture={cancel}
    onPointerUp={e=>{
      const current=state.current;
      if (!current || e.pointerId!==current.pointer)return;
      update(e);
      suppress.current=current.drag;
      cancel();
      if(current.space)space(current.space);
      else if(current.join)merge?.();
      else if (current.level!==current.at)move(current.at);
    }}
    onKeyDown={e=>{
      if(e.key==="Escape" && state.current) {e.preventDefault();e.stopPropagation();cancel();suppress.current=true;return;}
      if(e.key==="Escape"){arm(false);disarm();}
      if(e.key==="F10"&&e.shiftKey){e.preventDefault();menu(e.currentTarget.getBoundingClientRect(),true);return;}
      if (e.key!=="ArrowLeft" && e.key!=="ArrowRight")return;
      e.preventDefault();
      const delta=(e.key==="ArrowRight"?1:-1)*(rtl?-1:1);
      move(Math.max(0,Math.min(32,level+delta)));
    }}
    onClick={e=>{
      if (!suppress.current || e.detail===0){
        if(batch||e.ctrlKey||e.metaKey||e.shiftKey){arm(false);activate(e.ctrlKey||e.metaKey,e.shiftKey);}
        else if(armed){arm(false);menu(e.currentTarget.getBoundingClientRect(),!e.detail);}
        else {arm(true);select();}
      }
      suppress.current=false;
    }}><svg width="14" height="18" viewBox="0 0 14 18" aria-hidden="true">
      <path d="M4 3V15 M10 3V15" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"/>
    </svg></button></>;
}

type TargetProps = {
  text:string; lang:string; arrow:ArrowKind; characters?:boolean; active?:Anchor; choose:(range?:Anchor)=>void;
};
export function ArrowTarget({text,lang,arrow,choose,characters,active}:TargetProps) {
  if(arrow==="phrase")return <button type="button" className="target-phrase" onClick={()=>choose()}>{text}</button>;
  const runs=characters ? Array.from(new Intl.Segmenter(lang,{granularity:"grapheme"}).segment(text),
    ({segment,index})=>({start:index,end:index+segment.length,text:segment,word:/[\p{L}\p{N}]/u.test(segment)})) : wordRuns(text,lang);
  return <>{runs.map(w=>!w.word ? w.text :
    <button className="target-word" key={w.start}
      aria-pressed={active ? w.start < active.end && w.end > active.start : undefined} type="button"
      onClick={()=>choose({start:w.start,end:w.end})}>{w.text}</button>)}</>;
}
