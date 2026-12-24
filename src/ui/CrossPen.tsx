import {useEffect,useRef,type PointerEvent} from "react";
import {type Edge,strokes} from "../core/spanTools.ts";
import {logicalPin,visualPin} from "../core/decoration.ts";
import type {PhraseProject} from "../core/phrases.ts";
import type {Pen} from "../core/pen.ts";

type Row={field:HTMLTextAreaElement;shadow:HTMLElement;id:string;tabs?:number[]};
type Flight={pid:number;field:HTMLTextAreaElement;rows:Row[];start:Edge;x:number;y:number;
  marks:HTMLElement[];last?:Edge;frame:number};
function letter(row:Row,x:number,y:number):Edge|undefined{
  const node=row.shadow.firstChild;
  const text=node?.textContent;
  if(!node||!text)return;
  const range=document.createRange();
  const box=row.shadow.getBoundingClientRect();
  if(y<box.top||y>box.bottom)return;
  // Textarea carets outside the original field are clamped. Measure the
  // matching text node instead, preserving the browser's bidi visual order.
  const segmenter=new Intl.Segmenter("und",{granularity:"grapheme"});
  const segments=segmenter.segment(text);
  const x1=Math.max(box.left+1,Math.min(x,box.right-1));
  row.shadow.classList.add("pen-probe");
  const caret=document.caretPositionFromPoint?.(x1,y);
  row.shadow.classList.remove("pen-probe");
  const offset=caret?.offsetNode===node?caret.offset:undefined;
  const candidates=offset===undefined?segments:[segments.containing(offset),segments.containing(offset-1)];
  let best:Edge|undefined,distance=Infinity;
  for(const piece of candidates){
    if(!piece)continue;
    const start=piece.index,end=start+piece.segment.length;
    range.setStart(node,start);range.setEnd(node,end);
    for(const rect of range.getClientRects()){
      if(!rect.width)continue;
      const d=Math.max(rect.top-y,y-rect.bottom,0)*50+Math.max(rect.left-x,x-rect.right,0);
      if(d>=distance)continue;
      const pin=logicalPin(row.tabs,{start,end});
      if(pin.end===pin.start||!piece.segment.trim())continue;
      distance=d;best={id:row.id,...pin};
      if(!d)return best;
    }
  }
  return best;
}
function unpaint(f:Flight){
  for(const mark of f.marks)mark.remove();
  f.marks=[];
}
export function useCrossPen(project:PhraseProject|undefined,pen:Pen|undefined,apply:(a:Edge,b:Edge)=>void){
  const live=useRef<Flight|null>(null),consumed=useRef(false);
  function cancel(){
    const f=live.current;
    if(!f)return;
    live.current=null;
    cancelAnimationFrame(f.frame);
    unpaint(f);
    f.field.classList.remove("pen-sweeping");
    if(f.field.hasPointerCapture(f.pid))f.field.releasePointerCapture(f.pid);
    if(consumed.current)f.field.setSelectionRange(0,0);
  }
  useEffect(()=>{
    function escape(e:KeyboardEvent){
      if(!live.current||e.key!=="Escape")return;
      e.preventDefault();e.stopPropagation();consumed.current=true;cancel();
    }
    window.addEventListener("keydown",escape,true);
    window.addEventListener("blur",cancel);
    window.addEventListener("resize",cancel);
    return ()=>{
      window.removeEventListener("keydown",escape,true);
      window.removeEventListener("blur",cancel);
      window.removeEventListener("resize",cancel);cancel();
    };
  },[project,pen]);
  function down(e:PointerEvent<HTMLTextAreaElement>){
    consumed.current=false;
    if(!pen||!project||e.button!==0||!e.isPrimary||e.altKey||e.ctrlKey||e.shiftKey||e.metaKey)return;
    const field=e.currentTarget;
    const host=field.closest(".phrases");
    if(!host)return;
    const tabs=new Map(project.analyses[0].units.map(u=>[u.id,u.decoration?.tabs]));
    const rows=Array.from(host.querySelectorAll<HTMLTextAreaElement>("textarea[data-unit]"),el=>({
      field:el,shadow:el.parentElement!.querySelector<HTMLElement>(".word-shadow")!,id:el.dataset.unit!,tabs:tabs.get(el.dataset.unit!)
    }));
    const row=rows.find(r=>r.field===field);
    const start=row&&letter(row,e.clientX,e.clientY);
    if(!start)return;
    field.setPointerCapture(e.pointerId);
    live.current={field,rows,pid:e.pointerId,start,x:e.clientX,y:e.clientY,marks:[],frame:0};
  }
  function track(f:Flight){
    if(!project||live.current!==f)return;
    const {x,y}=f;
    const view=f.field.closest(".phrase-view")!;
    const bounds=view.getBoundingClientRect();
    const inside=y>=bounds.top&&y<=bounds.bottom&&x>=bounds.left&&x<=bounds.right;
    const row=inside?f.rows.find(r=>{
      const b=r.field.closest(".phrase-row")!.getBoundingClientRect();
      return b.top<=y&&b.bottom>y;
    }):undefined;
    if(!consumed.current&&row?.field===f.field)return;
    if(!consumed.current){
      const start=f.field.closest(".phrase-row")!.getBoundingClientRect();
      if(y>=start.top&&y<=start.bottom)return;
      consumed.current=true;f.field.classList.add("pen-sweeping");
    }
    const scroll=y<bounds.top+24?-12:y>bounds.bottom-24?12:0;
    if(inside&&scroll&&!f.frame){
      f.frame=requestAnimationFrame(()=>{
        f.frame=0;
        const old=view.scrollTop;
        view.scrollTop+=scroll;
        if(view.scrollTop!==old)track(f);
      });
    }
    const rect=row?.shadow.getBoundingClientRect();
    const end=row&&rect&&letter(row,x,Math.max(rect.top+3,Math.min(y,rect.bottom-3)));
    if(f.last&&end&&f.last.id===end.id&&f.last.start===end.start)return;
    unpaint(f);f.last=end;
    if(!end)return;
    const ranges=new Map(strokes(project,f.start,end).map(pin=>[pin.id,pin]));
    for(const item of f.rows){
      const pin=ranges.get(item.id),node=item.shadow.firstChild;
      if(!pin||!node)continue;
      const box=item.shadow.parentElement!.getBoundingClientRect();
      const visual=visualPin(item.tabs,pin);
      const range=document.createRange();
      range.setStart(node,visual.start);range.setEnd(node,visual.end);
      for(const r of range.getClientRects()){
        const mark=document.createElement("i");
        mark.className="span-preview";mark.setAttribute("aria-hidden","true");
        Object.assign(mark.style,{left:r.x-box.x+"px",top:r.y-box.y+"px",width:r.width+"px",height:r.height+"px"});
        item.shadow.parentElement!.append(mark);f.marks.push(mark);
      }
    }
  }
  function move(e:PointerEvent<HTMLTextAreaElement>,finish=false){
    const f=live.current;
    if(!f||f.pid!==e.pointerId)return;
    f.x=e.clientX;f.y=e.clientY;track(f);
    if(finish){
      cancel();
      if(consumed.current&&f.last)apply(f.start,f.last);
    }
  }
  return {consumed,events:{onPointerDown:down,onPointerMove:(e:PointerEvent<HTMLTextAreaElement>)=>move(e),
    onPointerUp:(e:PointerEvent<HTMLTextAreaElement>)=>move(e,true),onPointerCancel:cancel,onLostPointerCapture:cancel}};
}
