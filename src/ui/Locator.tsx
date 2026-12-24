import {useRef,useState,useLayoutEffect} from "react";
import {lookupRows,type Match} from "../core/locate.ts";
import type {LogicAnalysis,Source,Unit} from "../core/model.ts";
import type {Language,PhraseProject} from "../core/phrases.ts";
import {editionName} from "../core/scripture.ts";

type Props={initialQuery?:string;project:PhraseProject;units:Unit[];names:string[];analysis?:LogicAnalysis;columns?:Source[];
  zh:boolean;close:()=>void;select:(i:number)=>void;disabled:boolean};
export function Locator({initialQuery="",project,units,names,analysis,columns,zh,close,select,disabled}:Props){
  const msg=(a:string,b:string)=>zh?a:b;
  const [query,write]=useState(initialQuery);
  const [pos,position]=useState(-1);
  const input=useRef<HTMLInputElement>(null);
  const hits=lookupRows(project,units,query,names,analysis,columns).filter(m=>analysis||!units[m.row].decoration?.hidden);
  const current=hits[pos];
  useLayoutEffect(()=>{
    input.current?.focus();
    return ()=>document.querySelector(".sf-hit")?.classList.remove("sf-hit");
  },[]);
  function reveal(match:Match){
    const id=units[match.row].id;
    const target=match.lang===project.sources[0].id?
      document.querySelector(analysis?'[data-prop="'+id+'"]':'[data-unit="'+id+'"]'):
      document.querySelector('.aligned[data-lang="'+match.lang+'"][data-unit="'+id+'"]');
    if(!target)return;
    document.querySelector(".sf-hit")?.classList.remove("sf-hit");
    target.classList.add("sf-hit");
    target.scrollIntoView({block:"center",inline:"center",behavior:"instant"});
  }
  function finish(){
    const el=document.querySelector<HTMLElement>(".sf-hit");
    close();
    el?.focus({preventScroll:true});
  }
  function go(delta:number){
    if(!hits.length||disabled)return;
    const next=current?(pos+delta+hits.length)%hits.length:delta<0?hits.length-1:0;
    position(next);select(hits[next].row);
    requestAnimationFrame(()=>reveal(hits[next]));
  }
  return <div className="sf-find" role="search" onKeyDown={e=>{
    if(e.nativeEvent.isComposing)return;
    if(e.key==="Escape"){e.preventDefault();finish();}
    if(e.key==="Enter"&&e.target===input.current){e.preventDefault();go(e.shiftKey?-1:1);}
    if((e.ctrlKey||e.metaKey)&&["z","y"].includes(e.key.toLowerCase()))e.stopPropagation();
  }}>
    <input ref={input} type="search" dir="auto" autoComplete="off" value={query}
      aria-label={msg("在本段定位","Find in passage")} placeholder={msg("章:节、#行号或经文…","Verse, #row or text…")}
      onChange={e=>{write(e.target.value);position(-1);document.querySelector(".sf-hit")?.classList.remove("sf-hit");}}/>
    <output aria-live="polite">{current?(pos+1)+" / "+hits.length:query?hits.length+msg(" 处"," matches"):"↵"}</output>
    <button disabled={disabled||!hits.length} title="Shift + Enter" aria-label={msg("上一处","Previous match")} onClick={()=>go(-1)}>↑</button>
    <button disabled={disabled||!hits.length} title="Enter" aria-label={msg("下一处","Next match")} onClick={()=>go(1)}>↓</button>
    <span>{current?<bdi>{current.label} · {editionName(current.lang as Language)}</bdi>:msg("按 Enter 跳转，可忽略原文附加符号","Enter to jump · ignores diacritics")}</span>
    <button className="end-find" title="Esc" aria-label={msg("关闭定位","Close search")} onClick={finish}>×</button>
  </div>;
}

export function PassageProgress({names,logic,zh,title}:{names:string[];logic:boolean;zh:boolean;title:string}){
  const [range,setRange]=useState([0,0]);
  const bar=useRef<HTMLDivElement>(null);
  const rowSelector=logic?".logic-row":".phrase-row,.paper-row";
  useLayoutEffect(()=>{
    const app=bar.current!.closest(".phrasing")!;
    const main=app.querySelector(logic?".logic-main":".phrase-view")!;
    const rows=Array.from(main.querySelectorAll(rowSelector));
    if(!rows.length)return;
    let frame=0;
    function update(){
      const viewport=logic&&matchMedia("(max-width:900px)").matches?main.parentElement!:main;
      const rect=viewport.getBoundingClientRect();
      const sticky=main.querySelector(logic?".pick-strip":".path-strip")?.getBoundingClientRect();
      const top=sticky&&sticky.height>0&&sticky.top<=rect.top+2?Math.max(rect.top,sticky.bottom):rect.top;
      function lower(bound:number,edge:"top"|"bottom"){
        let lo=0,hi=rows.length;
        while(lo<hi){
          const k=(lo+hi)>>1;
          if(rows[k].getBoundingClientRect()[edge]<=bound)lo=k+1;
          else hi=k;
        }
        return lo;
      }
      const first=Math.min(rows.length-1,lower(top+18,"bottom"));
      const last=Math.max(first,lower(rect.bottom-18,"top")-1);
      setRange(old=>old[0]===first&&old[1]===last?old:[first,last]);
    }
    function schedule(){cancelAnimationFrame(frame);frame=requestAnimationFrame(update);}
    const observer=new ResizeObserver(schedule);
    observer.observe(main);observer.observe(rows[0].parentElement!);
    app.addEventListener("scroll",schedule,true);schedule();
    return ()=>{observer.disconnect();app.removeEventListener("scroll",schedule,true);cancelAnimationFrame(frame);};
  },[logic,rowSelector,names]);
  function jump(first:boolean){
    const rows=bar.current!.closest(".phrasing")!.querySelectorAll(rowSelector);
    rows[first?0:rows.length-1]?.scrollIntoView({block:"center",inline:"nearest"});
  }
  const [i,j]=range;
  return <div className="passage-progress" ref={bar}>
    <bdi>{title}</bdi>
    <span dir="ltr">{names[i]}{i===j?"":" – "+names[j]}</span>
    <span className="track" aria-hidden="true"><i style={{left:(100*i/names.length)+"%",width:(100*(j-i+1)/names.length)+"%"}}/></span>
    <small>{Math.min(j+1,names.length)} / {names.length}</small>
    <button onClick={()=>jump(true)}>{zh?"首行":"First"} ↑</button>
    <button onClick={()=>jump(false)}>{zh?"末行":"Last"} ↓</button>
  </div>;
}
