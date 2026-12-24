import {toSource} from "../core/connections.ts";
import {logicalPin} from "../core/decoration.ts";
import {useRef,useState,useEffect,type PointerEvent} from "react";
import type {PhraseAnalysis,Anchor} from "../core/model.ts";
import {anchors,canPoint} from "../core/retarget.ts";

export type Drop=(child:string,parent:string,pin?:Anchor,side?:"from"|"to")=>void;
type Candidate={parent:string;pin?:Anchor;rect:DOMRect;allowed:boolean};
type Stroke={id:string;pid:number;x:number;y:number;node:SVGPathElement;active:boolean;analysis:PhraseAnalysis};
type Ghost={fromX:number;fromY:number;x:number;y:number;candidate?:Candidate};

function target(svg:SVGSVGElement,a:PhraseAnalysis,id:string,x:number,y:number):Candidate|undefined{
  const host=svg.parentElement!;
  const row=Array.from(host.querySelectorAll<HTMLElement>(".phrase-row")).find(el=>{
    const box=el.getBoundingClientRect();
    return y>=box.top&&y<box.bottom&&x>=box.left&&x<box.right;
  });
  const text=row?.querySelector<HTMLElement>(".word-shadow");
  const node=text?.firstChild;
  const parent=row?.querySelector<HTMLElement>("[data-unit]")?.dataset.unit;
  const body=row?.querySelector<HTMLElement>(".phrase-body");
  if(!text||!node||!parent||!body)return;
  const box=body.getBoundingClientRect();
  if(x<box.left||x>box.right)return;
  const free=id.startsWith("ref-");
  const allowed=free||canPoint(a,id,parent);
  const range=document.createRange();
  for(const pin of anchors(node.textContent??"",text.lang)){
    range.setStart(node,pin.start);range.setEnd(node,pin.end);
    for(const rect of range.getClientRects()){
      if(x>=rect.left&&x<rect.right&&y>=rect.top&&y<=rect.bottom)return {parent,rect,pin:logicalPin(a.units.find(u=>u.id===parent)?.decoration?.tabs,pin),allowed};
    }
  }
  // The visible handle and indentation gutter explicitly target a whole row.
  const field=text.getBoundingClientRect();
  if(!free&&(x<field.left||x>field.right))return {parent,rect:field,allowed};
}

export function useRetarget(a:PhraseAnalysis,rtl:boolean,drop:Drop|undefined,pick:((id:string,x:number,y:number)=>void)|undefined,zh:boolean) {
  const current=useRef<Stroke|null>(null);
  const [ghost,show]=useState<Ghost>();
  function cancel(){
    const old=current.current;
    current.current=null;
    if(old?.node.hasPointerCapture(old.pid))old.node.releasePointerCapture(old.pid);
    if(old)show(undefined);
  }
  useEffect(()=>{
    function key(e:KeyboardEvent){
      if(!current.current)return;
      if(e.key==="Escape"){e.preventDefault();e.stopPropagation();}
      cancel();
    }
    window.addEventListener("keydown",key,true);
    window.addEventListener("blur",cancel);
    window.addEventListener("resize",cancel);
    return ()=>{
      window.removeEventListener("keydown",key,true);
      window.removeEventListener("blur",cancel);
      window.removeEventListener("resize",cancel);
      cancel();
    };
  },[a,rtl,!!drop]);
  function handlers(id:string,side:"from"|"to"="to"){
    function start(e:PointerEvent<SVGPathElement>){
      if(!drop||!e.isPrimary||e.button!==0||current.current)return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      current.current={id,pid:e.pointerId,x:e.clientX,y:e.clientY,node:e.currentTarget,active:false,analysis:a};
    }
    function move(e:PointerEvent<SVGPathElement>,finish=false){
      const s=current.current,svg=e.currentTarget.ownerSVGElement;
      if(!s||s.pid!==e.pointerId||s.id!==id||!svg)return;
      if(s.analysis!==a||!drop){cancel();return;}
      const x=e.clientX,y=e.clientY;
      if(!s.active&&Math.hypot(x-s.x,y-s.y)<5){
        if(finish){cancel();pick?.(id,x,y);}
        return;
      }
      s.active=true;
      const view=svg.closest(".phrase-view")?.getBoundingClientRect();
      const over=document.elementFromPoint(x,y);
      const candidate=view&&y>=view.top&&y<view.bottom&&over&&svg.parentElement?.contains(over)?target(svg,a,id,x,y):undefined;
      if(candidate?.pin&&id.startsWith("ref-")){
        const index=Number(id.slice(4)),edge=a.references?.[index];
        const other=side==="from"?edge?.to:edge?.from;
        try{
          const pin=toSource(a.units.find(u=>u.id===candidate.parent)!,candidate.pin,a.baseSourceId==="zh"?0:1);
          candidate.allowed=!!other&&(pin.verseIndex!==other.verseIndex||pin.start>=other.end||pin.end<=other.start);
          const same=(x:typeof pin,y:typeof pin)=>x.start===y.start&&x.end===y.end&&x.verseIndex===y.verseIndex;
          if(other&&a.references?.some((e,i)=>i!==index&&same(e[side],pin)&&same(e[side==="from"?"to":"from"],other)))candidate.allowed=false;
        }catch{candidate.allowed=false;}
      }
      if(finish){
        cancel();
        if(candidate?.allowed)drop(id,candidate.parent,candidate.pin,side);
        return;
      }
      const r=svg.getBoundingClientRect();
      const at=(px:number)=>rtl?r.right-px:px-r.left;
      const fixed=side==="from"?e.currentTarget.closest("g")?.querySelector<SVGPathElement>("path.arrow-tip"):undefined;
      const origin=(fixed??e.currentTarget).getPointAtLength(0);
      show({fromX:origin.x,fromY:origin.y,x:at(x),y:y-r.top,candidate});
    }
    return {onPointerDown:start,onPointerMove:(e:PointerEvent<SVGPathElement>)=>move(e),
      onPointerUp:(e:PointerEvent<SVGPathElement>)=>move(e,true),onPointerCancel:cancel,
      onLostPointerCapture:()=>{if(current.current?.id===id)cancel();}};
  }
  const bounds=current.current?.node.ownerSVGElement?.getBoundingClientRect();
  const hit=ghost?.candidate;
  const rect=hit?.rect;
  const overlay=ghost&&bounds&&<g className="arrow-ghost" data-state={!hit?"pending":hit.allowed?"allowed":"blocked"}>
    {rect&&<rect x={(rtl?bounds.right-rect.right:rect.left-bounds.left)-2} y={rect.top-bounds.top-2}
      width={rect.width+4} height={rect.height+4} rx="4"/>}
    <path d={"M "+ghost.fromX+" "+ghost.fromY+" Q "+ghost.fromX+" "+ghost.y+" "+ghost.x+" "+ghost.y}/>
    <circle cx={ghost.x} cy={ghost.y} r="4"/>
  </g>;
  const help=zh?"单击编辑样式，拖到词上指定中心词，拖到手柄指定短语，Esc 取消":"Click to style. Drag to a word or a phrase handle. Esc cancels.";
  return {handlers,overlay,help,dragging:!!ghost};
}
