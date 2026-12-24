import {useLayoutEffect,useRef,useState} from "react";
import {tones,visualPin,type Decoration,type FormatAction} from "../core/decoration.ts";
import type {Anchor} from "../core/model.ts";
import "./../styles/decoration.css";

type Common={zh:boolean;d?:Decoration;apply:(action:FormatAction)=>void};
export function WordTools({zh,d,apply,pin}:Common&{pin:Anchor}){
  const under=d?.underlines?.some(r=>r.start<=pin.start&&r.end>=pin.end);
  const active=d?.washes?.find(w=>w.start<=pin.start&&w.end>=pin.end)?.tone;
  const touched=d?.washes?.some(w=>w.start<pin.end&&pin.start<w.end);
  const tab=d?.tabs?.includes(pin.start);
  const labels=zh?["金黄","青绿","天蓝","玫红","紫罗兰"]:["Amber","Mint","Blue","Rose","Violet"];
  const name=zh?"高亮":"Highlight";
  return <>
    <button className="quick-tab" aria-pressed={!!tab} onClick={()=>apply({tool:"tab",at:pin.start})}>
      <i aria-hidden="true">{tab?"⇤":"⇥"}</i>{tab?(zh?"移除词前缩进":"Remove inline tab"):(zh?"在这里插入缩进":"Insert tab before word")}</button>
    <button className="quick-underline" aria-pressed={!!under} onClick={()=>apply({tool:"underline",range:pin})}>
      <i aria-hidden="true"><u>U</u></i>{under?(zh?"移除下划线":"Remove underline"):(zh?"加下划线":"Underline")}</button>
    <div className="wash-tools" role="group" aria-label={name}>
      <div className="wash-label">{name}</div>
      {tones.map((tone,i)=><button key={tone} className="wash-color" data-tone={tone} title={labels[i]}
        aria-label={name+" · "+labels[i]} aria-pressed={active===tone}
        onClick={()=>apply({tool:"wash",range:pin,tone})}><span>{active===tone?"✓":""}</span></button>)}
      <button className="wash-erase" title={zh?"清除高亮":"Erase highlight"} aria-label={zh?"清除高亮":"Erase highlight"}
        disabled={!touched} onClick={()=>apply({tool:"wash",range:pin})}>∅</button>
    </div>
  </>;
}

export function RowTools({zh,d,apply,heading}:Common&{heading:()=>void}){
  const gap=d?.gap??0;
  return <>
    <button className="add-heading" onClick={heading}><i aria-hidden="true">T</i>{d?.heading?(zh?"编辑小标题":"Edit heading"):(zh?"在上方加小标题":"Add heading above")}…</button>
    <button className="add-box" aria-pressed={!!d?.box} onClick={()=>apply({tool:"box"})}>
      <i aria-hidden="true">□</i>{d?.box?(zh?"移除短语方框":"Unbox phrase"):(zh?"给短语加框":"Box this phrase")}</button>
    <div className="gap-controls">
      <span>{zh?"上方空行":"Lines above"}</span>
      <button className="gap-less" disabled={!gap} aria-label={zh?"减少空行":"Remove blank line"} onClick={()=>apply({tool:"gap",delta:-1})}>−</button>
      <output>{gap}</output>
      <button className="gap-more" disabled={gap>=4} aria-label={zh?"增加空行":"Add blank line"} onClick={()=>apply({tool:"gap",delta:1})}>+</button>
    </div>
  </>;
}

export function HeadingForm({initial,zh,save,close}:{initial:string;zh:boolean;save:(text:string)=>void;close:()=>void}){
  const [text,set]=useState(initial);
  const ref=useRef<HTMLDialogElement>(null);
  useLayoutEffect(()=>{
    const d=ref.current!;
    d.showModal();d.querySelector("input")?.select();
    return ()=>d.close();
  },[]);
  const bad=/[\p{Cc}\p{Cs}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(text);
  return <dialog className="heading-form" ref={ref} aria-labelledby="heading-label" onCancel={e=>{e.preventDefault();close();}}>
    <form onSubmit={e=>{e.preventDefault();if(!bad&&text.trim())save(text.trim());}}>
      <label id="heading-label" htmlFor="sf-section">{zh?"短语上方的小标题":"Heading above phrase"}</label>
      <input id="sf-section" dir="auto" autoComplete="off" maxLength={80} value={text} onChange={e=>set(e.target.value)}
        placeholder={zh?"例如，得救的根基":"Section title"}/>
      <small>{bad?(zh?"请移除控制字符":"Remove control characters"):text.length+" / 80"}</small>
      <footer>
        {initial&&<button className="drop-heading" type="button" onClick={()=>save("")}>{zh?"移除标题":"Remove"}</button>}
        <button type="button" onClick={close}>{zh?"取消":"Cancel"}</button>
        <button type="submit" className="primary" disabled={bad||!text.trim()}>{zh?"确定":"Apply"}</button>
      </footer>
    </form>
  </dialog>;
}

// Only draw overlays. Both text nodes stay intact for selection and CDP/DOM ranges.
export function Ink({d}:{d:Decoration}){
  const ref=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const layer=ref.current!,host=layer.parentElement!,text=host.querySelector<HTMLElement>(".word-shadow,.read-ink");
    const node=text?.firstChild;
    if(!node)return;
    function paint(){
      const base=layer.getBoundingClientRect(),range=document.createRange();
      const fragment=document.createDocumentFragment();
      function rect(r:DOMRect,tone?:string){
        const item=document.createElement("i");
        if(tone)item.dataset.tone=tone;
        const x=tone?0:4,y=tone?1:3;
        Object.assign(item.style,{left:(r.left-base.left-x)+"px",top:(r.top-base.top-y)+"px",width:(r.width+2*x)+"px",height:(r.height+2*y)+"px"});
        fragment.append(item);
      }
      if(d.box){
        range.selectNodeContents(node!);
        rect(range.getBoundingClientRect());
      }
      for(const w of d.washes??[]){
        const pin=visualPin(d.tabs,w);
        range.setStart(node!,pin.start);range.setEnd(node!,pin.end);
        for(const r of range.getClientRects())if(r.width>0)rect(r,w.tone);
      }
      for(const line of d.underlines??[]){
        const pin=visualPin(d.tabs,line);
        range.setStart(node!,pin.start);range.setEnd(node!,pin.end);
        for(const r of range.getClientRects()){
          if(!r.width)continue;
          const item=document.createElement("b");
          Object.assign(item.style,{left:(r.left-base.left)+"px",top:(r.bottom-base.top-1)+"px",width:r.width+"px"});
          fragment.append(item);
        }
      }
      layer.replaceChildren(fragment);
    }
    paint();
    const watcher=new ResizeObserver(paint);
    watcher.observe(host);
    document.fonts.addEventListener("loadingdone",paint);
    return ()=>{watcher.disconnect();document.fonts.removeEventListener("loadingdone",paint);};
  });
  return <div aria-hidden="true" ref={ref} className="phrase-ink"/>;
}
