import {TintPicker} from "./StudyTools.tsx";
import {RowTools,WordTools} from "./Decoration.tsx";
import type {Decoration,FormatAction} from "../core/decoration.ts";
import {fit,placeMenu,type Block,type Box} from "../layout/popup.ts";
import {useLayoutEffect,useRef,useState} from "react";
import {actionRuns} from "../core/words.ts";
import type {LineStyle,Marks} from "../core/model.ts";
import {labels,palette} from "./MarkPanel.tsx";
import "../styles/phrase-actions.css";

type Hit=ReturnType<typeof actionRuns>[number];
type Point={x:number;top:number;bottom:number};
export type Popup=Point & {id:string;keyboard?:boolean} & (
  {kind:"word";run:Hit;split:boolean;rect:DOMRect} |
  {kind:"row"} | {kind:"line";target:number|"parent"});
type Field="relation"|"category";
type Props={
  level:number;minimum:number;maximum:number;depth:number;previous?:number;count:number;positionAt:(n:number)=>void;
  nudges:{side:"from"|"to";dir:number;word?:string;run:()=>void}[];
  at:Popup;hide:()=>void;ungroup:()=>void;pickGroup:()=>void;
  tint:(value?:import("../core/decoration.ts").Tone)=>void;reverse:()=>void;redirect:(side:"from"|"to")=>void;d?:Decoration;apply:(action:FormatAction)=>void;heading:()=>void;lineKind?:string;zh:boolean;index:number;name:string;lineName?:string;marks?:Marks;style?:LineStyle;many:boolean;
  dismiss:(restore?:boolean)=>void;split:()=>void;merge:()=>void;draw:()=>void;search:()=>void;
  inspect:(field:Field|"memo"|"line")=>void;change:(field:Field,value:string)=>void;
  reuse:()=>void;paint:(next:LineStyle)=>void;remove:()=>void};

export function wordPopup(field:HTMLTextAreaElement,id:string,text:string,lang:string,
  hit:{x:number;y:number}|{caret:number}):Popup|undefined {
  const node=field.parentElement?.querySelector(".word-shadow")?.firstChild;
  if(!node||node.textContent!==text)return;
  const range=document.createRange();
  const keyboard="caret" in hit;
  for(const run of actionRuns(text,lang)){
    if(keyboard && (hit.caret<run.start || hit.caret>=run.end && run.end!==text.length))continue;
    range.setStart(node,run.start);range.setEnd(node,run.end);
    for(const rect of range.getClientRects()){
      if(!keyboard && (hit.x<rect.left||hit.x>=rect.right||hit.y<rect.top||hit.y>rect.bottom))continue;
      return {kind:"word",id,run,keyboard,rect,x:(rect.left+rect.right)/2,top:rect.top,bottom:rect.bottom,
        split:!!text.slice(0,run.start).trim()};
    }
  }
}


function geometry(el:HTMLElement,at:Popup){
  const host=el.closest(".phrasing")!.querySelector<HTMLElement>(".phrase-view")!;
  const bounds=host.getBoundingClientRect();
  const view={left:bounds.left,right:bounds.right,bottom:bounds.bottom,
    top:Math.max(bounds.top,host.querySelector(".phrases")?.getBoundingClientRect().top??bounds.top)};
  const blocks:Block[]=[];
  const add=(rect:DOMRect,weight:number)=>{
    if(rect.width+rect.height<1||rect.bottom<view.top||rect.top>view.bottom)return;
    blocks.push({left:rect.left,right:rect.right,top:rect.top,bottom:rect.bottom,weight});
  };
  const range=document.createRange();
  let anchor:Box={left:at.x-5,right:at.x+5,top:at.top,bottom:at.bottom};
  if(at.kind==="word")anchor=at.rect;
  for(const title of host.querySelectorAll(".verse-heading"))add(title.getBoundingClientRect(),2);
  for(const row of host.querySelectorAll<HTMLElement>(".phrase-row")){
    const box=row.getBoundingClientRect();
    if(box.bottom<view.top||box.top>view.bottom)continue;
    const target=row.dataset.current==="true";
    const shadow=row.querySelector(".word-shadow");
    if(shadow){
      range.selectNodeContents(shadow);
      for(const rect of range.getClientRects())add(rect,target?10:3);
    }
    for(const item of row.querySelectorAll(".grip,.number-tag,.map-relation,.annotation,.phrase-parent")){
      const bounds=item.getBoundingClientRect();
      if(at.kind==="row"&&target&&item.matches(".grip"))anchor=bounds;
      add(bounds,item.matches(".grip")?3:item.matches(".number-tag")?1:.15);
    }
  }
  const line=at.kind==="line"?(at.target==="parent"?at.id:"ref-"+at.target):"";
  for(const g of host.querySelectorAll<SVGGElement>(".dependency-lines g[data-from]")){
    const route=g.querySelector(".route");
    if(!route||!route.getClientRects().length)continue;
    const active=g.dataset.from===line;
    add(route.getBoundingClientRect(),active?14:1);
  }
  const rtl=host.querySelector(".phrases")?.getAttribute("data-rtl")==="true";
  return placeMenu(el.getBoundingClientRect(),{width:innerWidth,height:innerHeight},view,anchor,blocks,rtl);
}

export function PhraseActions({level,minimum,maximum,previous,depth,count,positionAt,nudges,at,d,hide,ungroup,pickGroup,tint,reverse,redirect,apply,heading,lineKind,zh,index,name,lineName,marks,style={},many,dismiss,split,merge,draw,search,
  inspect,change,paint,reuse,remove}:Props){
  const t=labels[zh?"zh":"en"];
  const tr=(cn:string,en:string)=>zh?cn:en;
  const [field,page]=useState<Field|"layout"|"step">();
  const root=useRef<HTMLDivElement>(null);
  const drag=useRef<{id:number;x:number;y:number;dx:number;dy:number}|null>(null);
  const moved=useRef<{x:number;y:number}|null>(null);
  function position(x:number,y:number){
    const el=root.current!;
    const point=fit(x,y,el.getBoundingClientRect(),{width:innerWidth,height:innerHeight});
    el.style.left=point.x+"px";el.style.top=point.y+"px";
    moved.current=point;
  }
  const wasSubpage=useRef(false);
  const close=useRef(dismiss);
  close.current=dismiss;
  useLayoutEffect(()=>{
    const box=root.current!;
    const outside=(e:Event)=>{if(!box.contains(e.target as Node))close.current();};
    const cancel=()=>close.current();
    const key=(e:KeyboardEvent)=>{
      if(e.key==="Escape"){
        e.stopPropagation();e.preventDefault();close.current(true);return;
      }
      if(!box.contains(e.target as Node)){
        if(e.key==="ArrowDown"&&e.altKey){
          e.preventDefault();e.stopPropagation();box.querySelector("button:not(:disabled)")?.scrollIntoView({block:"nearest"});
          box.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({preventScroll:true});
        }else if(!["Alt","Shift","Meta","Control"].includes(e.key))cancel();
      }else if(e.ctrlKey||e.metaKey||e.key==="F8")cancel();
    };
    document.addEventListener("pointerdown",outside,true);
    document.addEventListener("focusin",outside,true);
    document.addEventListener("scroll",outside,true);
    window.addEventListener("blur",cancel);
    window.addEventListener("resize",cancel);
    window.addEventListener("keydown",key,true);
    return ()=>{
      document.removeEventListener("pointerdown",outside,true);
      document.removeEventListener("focusin",outside,true);
      document.removeEventListener("scroll",outside,true);
      window.removeEventListener("blur",cancel);
      window.removeEventListener("resize",cancel);
      window.removeEventListener("keydown",key,true);
    };
  },[]);
  useLayoutEffect(()=>{
    const el=root.current!;
    if(moved.current)position(moved.current.x,moved.current.y);
    else{
      const spot=geometry(el,at);
      el.style.left=spot.x+"px";el.style.top=spot.y+"px";
    }
    el.scrollTop=0;
    const returning=wasSubpage.current;
    wasSubpage.current=!!field;
    if(at.keyboard||field||returning||el.contains(document.activeElement))
      el.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({preventScroll:true});
  },[at,field]);
  const title=field==="layout"?tr("调整缩进","Set indent"):field==="step"?tr("微调箭头","Adjust arrow"):field?t[field]:at.kind==="word"?at.run.text:at.kind==="row"?name:lineName||t.style;
  return <>
    {at.kind==="word"&&<span className="word-focus" aria-hidden="true" style={{left:at.rect.left,top:at.rect.top,width:at.rect.width,height:at.rect.height}}/>}
    <div ref={root} className="phrase-popup" role="dialog" aria-label={title} data-kind={at.kind}
      onKeyDown={e=>{
        if(e.altKey&&e.key.startsWith("Arrow")){
          e.preventDefault();e.stopPropagation();
          const box=e.currentTarget.getBoundingClientRect();
          position(box.left+(e.key==="ArrowLeft"?-24:e.key==="ArrowRight"?24:0),
            box.top+(e.key==="ArrowUp"?-24:e.key==="ArrowDown"?24:0));
          return;
        }
        if(!["ArrowDown","ArrowUp","ArrowLeft","ArrowRight","Home","End"].includes(e.key))return;
        e.preventDefault();
        const keys=Array.from(root.current!.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
        const pos=keys.indexOf(document.activeElement as HTMLButtonElement);
        const step=e.key==="ArrowUp"||e.key==="ArrowLeft"?-1:1;
        keys[e.key==="Home"?0:e.key==="End"?keys.length-1:(pos+step+keys.length)%keys.length]?.focus();
      }}>
      <div className="quick-head" title={tr("拖动标题栏移动菜单 · Alt + 方向键","Drag to move · Alt + arrows")}
        onPointerDown={e=>{
          if(!e.isPrimary||e.button!==0||(e.target as Element).closest("button"))return;
          e.preventDefault();
          const {left,top}=root.current!.getBoundingClientRect();
          drag.current={id:e.pointerId,x:left,y:top,dx:e.clientX-left,dy:e.clientY-top};
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={e=>{
          const d=drag.current;
          if(d&&d.id===e.pointerId)position(e.clientX-d.dx,e.clientY-d.dy);
        }}
        onPointerUp={()=>{drag.current=null;}}
        onPointerCancel={()=>{const d=drag.current;if(d)position(d.x,d.y);drag.current=null;}}
        onLostPointerCapture={()=>{drag.current=null;}}>
        <svg className="quick-handle" width="10" height="16" viewBox="0 0 10 16" aria-hidden="true">
          <path d="M2 3v10M7 3v10" stroke="currentColor" strokeWidth="2.5" strokeDasharray=".1 4.9" strokeLinecap="round"/>
        </svg>
        {field&&<button aria-label={tr("返回","Back")} onClick={()=>page(undefined)}>‹</button>}
        <strong title={title}><bdi>{title}</bdi></strong>
        <small>{t.line} {index+1}</small>
      </div>
      {field==="layout"?<>
        <div className="indent-palette">
          <small>{count>1?tr("整组移动","Group")+" · "+count:tr("缩进级别","Indent level")} · {level}</small>
          <div className="indent-levels">
            {Array.from({length:Math.min(8,maximum-minimum+1)},(_,k)=>Math.max(minimum,Math.min(level-3,maximum-7))+k)
              .map(value=><button key={value} aria-pressed={value===level} onClick={()=>positionAt(value)}>{value}</button>)}
          </div>
        </div>
        <button className="indent-align" disabled={previous===undefined||previous<minimum||previous>maximum}
          onClick={()=>positionAt(previous!)}>{tr("与上一行对齐","Align with previous")}<small>{previous??"—"}</small></button>
        <button className="indent-depth" disabled={depth<minimum||depth>maximum}
          onClick={()=>positionAt(depth)}>{tr("按依附层级缩进","Match depth")}<small>{depth}</small></button>
        <button className="indent-edge" onClick={()=>positionAt(minimum)}>{tr("移到行首","Move to margin")}</button>
      </>:field==="step"?<>
        {nudges.map(n=><button className={"step-"+n.side} key={n.side+n.dir} disabled={!n.word} onClick={n.run}>
          {n.side==="from"?tr("起点","Start"):tr("终点","End")} · {n.dir<0?tr("往前","Previous"):tr("往后","Next")}
          <small><bdi>{n.word??"—"}</bdi></small></button>)}
      </>:field?<><div className="quick-grid">
        {(field==="relation"?t.relations:t.classes).map(v=><button key={v} aria-pressed={marks?.[field]===v}
          onClick={()=>change(field,v===marks?.[field]?"":v)}>{v}</button>)}
        </div>
        {field==="category"&&<TintPicker zh={zh} value={d?.tint} choose={tint}/>}
        <div className="quick-pair">
          <button onClick={()=>inspect(field)}>{t.other}…</button>
          <button disabled={!marks?.[field]} onClick={()=>change(field,"")}>{t.clear}</button></div></>:
      at.kind==="word"?<>
        <button className="quick-split" disabled={!at.split} onClick={split}><i>↵</i>{tr("从这里另起一行","Break before this word")}<small>{tr("Ctrl 点选","Ctrl + click")}</small></button>
        <button className="quick-draw" disabled={!at.run.word} onClick={draw}><i>↗</i>{tr("从这里画自由箭头","Start a free arrow")}</button>
        <WordTools zh={zh} d={d} apply={apply} pin={{start:at.run.start,end:at.run.end}}/>
        <button onClick={search} className="quick-search"><i><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><circle cx="6.4" cy="6.4" r="4.7"/><path d="m10 10 4 4"/></svg></i>{tr("在本段查找","Find in this passage")}</button>
      </>:at.kind==="row"?<>
        <button disabled={!many} className="quick-draw" onClick={draw}><i>↰</i>{tr("从这行画箭头","Start an arrow")}</button>
        <button className="quick-relation" onClick={()=>page("relation")}><i>↳</i>{t.relation}<small>{marks?.relation} ›</small></button>
        <button className="quick-category" onClick={()=>page("category")}><i>◇</i>{t.category}<small>{marks?.category} ›</small></button>
        <button className="quick-memo" onClick={()=>inspect("memo")}><i>✎</i>{t.note}…</button>
        <button className="quick-layout" onClick={()=>page("layout")}><i>⇥</i>{tr("调整缩进","Set indent")}<small>{level} ›</small></button>
        <RowTools zh={zh} d={d} apply={apply} heading={heading}/>
        <button className="quick-hide" onClick={hide}><i>◌</i>{tr("隐藏短语","Hide phrase")}</button>
        {d?.group&&<div className="quick-pair group-pair">
          <button className="select-bundle" onClick={pickGroup}>{tr("选中全组","Select group")} · {d.group}</button>
          <button className="ungroup" onClick={ungroup}>{tr("取消分组","Ungroup")}</button>
        </div>}
        <button className="quick-merge" disabled={!index} onClick={merge}><i>↑</i>{tr("合并到上一行","Merge into line above")}<small>{tr("上拖","Drag up")}</small></button>
      </>:<>
        <svg className="quick-sample" data-kind={lineKind} aria-hidden="true" viewBox="0 0 208 16"
          style={{color:style.color||"var(--arrow)"}}>
          <path d="M6 8H194" stroke="currentColor" strokeLinecap="round" strokeWidth={style.weight==="bold"?3.5:style.weight==="thin"?1.35:2.2}
            strokeDasharray={style.pattern==="dash"?"7 5":style.pattern==="dot"?".5 5":"none"}/>
          <path d="M202 8l-10 -5v10Z" fill="currentColor"/>
        </svg>
        <div className="quick-tools">
          <div className="quick-grid" role="group" aria-label={t.palette}>
            {palette.map((color,i)=><button key={color} title={t.colors[i]} aria-label={t.colors[i]}
              aria-pressed={style.color===color} onClick={()=>paint({...style,color})}>
              <span style={{backgroundColor:color}}>{style.color===color?"✓":""}</span></button>)}
          </div>
          <div className="quick-grid" role="group" aria-label={t.style}>
            {(["solid","dash","dot"] as const).map((p,i)=>(["thin","medium","bold"] as const).map((w,j)=>{
              const desc=t.patterns[i]+" · "+t.weights[j];
              return <button key={desc} aria-label={desc} title={desc}
                aria-pressed={(style.pattern??"solid")===p&&(style.weight??"medium")===w}
                onClick={()=>paint({...(style.color?{color:style.color}:{}),...(p==="solid"?{}:{pattern:p}),...(w==="medium"?{}:{weight:w})})}>
                <svg width="27" height="10" aria-hidden="true"><path d="M3 5H24" stroke="currentColor" strokeWidth={[1.3,2.4,4][j]}
                  strokeDasharray={["none","5 4","0.4 5"][i]} strokeLinecap="round"/></svg>
              </button>;
            }))}
          </div>
        </div>
        <div className="quick-pair">
          <button onClick={()=>paint({})}>{t.reset}</button><button onClick={()=>inspect("line")}>{tr("更多样式","More styles")}…</button>
        </div>
        {typeof at.target==="number"&&<div className="quick-pair">
          <button className="quick-origin" onClick={()=>redirect("from")}>{tr("改起点","Move start")}</button>
          <button className="quick-end" onClick={()=>redirect("to")}>{tr("改终点","Move end")}</button>
        </div>}
        {typeof at.target==="number"&&<div className="quick-pair">
          <button className="quick-step" onClick={()=>page("step")}>{tr("微调箭头","Adjust arrow")} ›</button>
          <button className="quick-reverse" onClick={reverse}>{tr("反转方向","Reverse arrow")}</button></div>}
        <button className="quick-reuse" onClick={reuse}>{tr("下一支箭头沿用此样式","Use for the next arrow")}</button>
        <button className="quick-remove" onClick={remove}>{tr("移除这支箭头","Remove this arrow")}</button>
      </>}
      <button className="quick-close" aria-label={t.done} onClick={()=>dismiss(true)}>×</button>
    </div>
  </>;
}
