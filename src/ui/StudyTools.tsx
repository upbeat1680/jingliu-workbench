import {useEffect,useRef,useState,type PointerEvent} from "react";
import {tones,logicalPin,type Tone} from "../core/decoration.ts";
import {toSource} from "../core/connections.ts";
import type {PhraseAnalysis,WordPin} from "../core/model.ts";
import {actionRuns} from "../core/words.ts";
import "../styles/study-tools.css";

export function TintPicker({value,zh,choose}:{value?:Tone;zh:boolean;choose:(tone?:Tone)=>void}){
  const names=zh?["金黄","青绿","天蓝","玫红","紫罗兰"]:["Amber","Mint","Blue","Rose","Violet"];
  return <div className="tint-picker" role="group" aria-label={zh?"分类色":"Category color"}>
    <small>{zh?"分类色":"Color"}</small>
    {tones.map((tone,i)=><button key={tone} className="tint" data-tone={tone} aria-pressed={tone===value}
      title={names[i]} aria-label={names[i]} onClick={()=>choose(tone)}><i>{tone===value?"✓":""}</i></button>)}
    <button title={zh?"清除分类色":"No color"} aria-label={zh?"清除分类色":"No color"} onClick={()=>choose()}>∅</button>
  </div>;
}

type Hit={pin:WordPin;x:number;y:number;rect:DOMRect;id:string};
type Drag={a:PhraseAnalysis;node:HTMLElement;pid:number;from:Hit};
type Ghost={from:Hit;to?:Hit;x:number;y:number};

function hit(a:PhraseAnalysis,x:number,y:number){
  const field=document.elementsFromPoint(x,y).find(el=>el.matches(".phrase-row textarea[data-unit]"));
  const text=field?.parentElement?.querySelector<HTMLElement>(".word-shadow");
  const node=text?.firstChild,unit=a.units.find(u=>u.id===field?.getAttribute("data-unit"));
  if(!text||!node||!unit)return;
  const range=document.createRange();
  for(const w of actionRuns(node.textContent??"",text.lang)){
    if(!w.word)continue;
    range.setStart(node,w.start);range.setEnd(node,w.end);
    for(const rect of range.getClientRects()){
      if(x<rect.left||x>=rect.right||y<rect.top||y>rect.bottom)continue;
      const logical=logicalPin(unit.decoration?.tabs,w);
      return {id:unit.id,x:rect.x+rect.width/2,y:rect.y+rect.height/2,rect,
        pin:toSource(unit,logical,text.lang==="zh"?0:1)};
    }
  }
}
export function useFreeLink(a:PhraseAnalysis|undefined,commit:(from:Hit,to:Hit)=>void){
  const state=useRef<Drag|null>(null);
  const [ghost,show]=useState<Ghost>();
  const suppress=useRef(false);
  function stop(){
    const s=state.current;
    if(!s)return;
    state.current=null;
    if(s.node.hasPointerCapture(s.pid))s.node.releasePointerCapture(s.pid);
    show(undefined);
  }
  useEffect(()=>{
    function key(e:KeyboardEvent){
      if(state.current&&e.key==="Escape"){e.preventDefault();e.stopPropagation();stop();}
    }
    window.addEventListener("keydown",key,true);
    window.addEventListener("blur",stop);
    window.addEventListener("resize",stop);
    window.addEventListener("scroll",stop,true);
    return ()=>{
      window.removeEventListener("keydown",key,true);
      window.removeEventListener("blur",stop);
      window.removeEventListener("resize",stop);
      window.removeEventListener("scroll",stop,true);stop();
    };
  },[a]);
  function begin(e:PointerEvent<HTMLTextAreaElement>){
    suppress.current=false;
    if(!a||!e.altKey||e.ctrlKey||e.metaKey||!e.isPrimary||e.button!==0)return;
    const from=hit(a,e.clientX,e.clientY);
    if(!from)return;
    e.preventDefault();suppress.current=true;
    e.currentTarget.setPointerCapture(e.pointerId);
    state.current={a,node:e.currentTarget,pid:e.pointerId,from};
    show({from,x:e.clientX,y:e.clientY});
  }
  function track(e:PointerEvent<HTMLTextAreaElement>,finish=false){
    const s=state.current;
    if(!s||s.a!==a||s.pid!==e.pointerId)return;
    const x=e.clientX,y=e.clientY;
    const to=hit(s.a,x,y),from=s.from;
    const valid=to&&(to.pin.verseIndex!==from.pin.verseIndex||to.pin.start>=from.pin.end||to.pin.end<=from.pin.start);
    if(finish){stop();if(to&&valid)commit(from,to);}
    else show({from,to:valid?to:undefined,x,y});
  }
  let preview;
  if(ghost){
    const {from,to,x,y}=ghost,tx=to?.x??x,ty=to?.y??y;
    const k=Math.max(20,Math.abs(tx-from.x)*.2);
    const r=to?.rect;
    preview=<svg className="free-preview" data-valid={!!to} aria-hidden="true">
      {r&&<rect x={r.x-2} y={r.y-1} width={r.width+4} height={r.height+2} rx="4"/>}
      <circle cx={from.x} cy={from.y} r="4"/>
      <path d={"M "+from.x+" "+from.y+" Q "+((from.x+tx)/2)+" "+((from.y+ty)/2-k)+" "+tx+" "+ty}/>
      <circle cx={tx} cy={ty} r="4"/>
    </svg>;
  }
  return {preview,suppress,events:{onPointerDown:begin,onPointerMove:(e:PointerEvent<HTMLTextAreaElement>)=>track(e),
    onPointerUp:(e:PointerEvent<HTMLTextAreaElement>)=>track(e,true),onPointerCancel:stop,onLostPointerCapture:stop}};
}
