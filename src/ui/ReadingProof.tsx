import {useLayoutEffect,useRef,useState,type RefObject} from "react";
import {readingCuts,type Block} from "../layout/readingCuts.ts";

type Props={area:RefObject<HTMLDivElement|null>;title:string;credit:string;zh:boolean;close:()=>void};
function el(name:string,cls:string,text?:string){
  const item=document.createElement(name);item.className=cls;
  if(text)item.textContent=text;
  return item;
}

function render(host:HTMLElement,title:string,credit:string,wide:boolean){
  const bounds=host.getBoundingClientRect();
  const width=wide?1120:792,height=wide?792:1120;
  const scale=Math.min(1,(width-88)/bounds.width);
  const capacity=(height-166)/scale;
  if(!bounds.width||!bounds.height)throw Error("size");
  const rows=Array.from(host.querySelectorAll<HTMLElement>(":scope > .paper-row"));
  const items:Block[]=rows.map((node,i)=>{
    const before=node.previousElementSibling;
    const first=before?.matches(".section-space")?before:node;
    const rect=node.getBoundingClientRect();
    const top=i?first.getBoundingClientRect().top-bounds.top:0;
    const bottom=i===rows.length-1?bounds.height:rect.bottom-bounds.top;
    const lines:number[]=[];
    if(bottom-top>capacity){
      const range=document.createRange();
      range.selectNodeContents(node);
      const boxes=Array.from(range.getClientRects()).filter(b=>b.height>0&&b.height<100&&b.width>0).sort((a,b)=>a.top-b.top);
      let tail=0;
      for(const box of boxes){
        if(box.top>tail&&tail)lines.push((tail+box.top)/2-bounds.top);
        tail=Math.max(tail,box.bottom);
      }
    }
    return {top,bottom,group:node.dataset.bundle,lines};
  });
  const slices=readingCuts(items,bounds.height,capacity);
  const page=document.createDocumentFragment();
  const pieces=Array.from(host.children).map(node=>({node,rect:node.getBoundingClientRect()}));
  const indent=getComputedStyle(host).getPropertyValue("--indent");
  for(const [n,slice] of slices.entries()){
    const paper=el("article","proof-page");
    const heading=el("div","proof-head");
    heading.append(el("bdi","proof-title",title),el("span","","ScriptureFlow  /  经流"));
    const crop=el("div","proof-crop");
    crop.style.height=(slice.end-slice.top)*scale+"px";
    const canvas=host.cloneNode(false) as HTMLElement;
    canvas.style.setProperty("--indent",indent);
    Object.assign(canvas.style,{width:bounds.width+"px",height:bounds.height+"px",padding:"0",margin:"0",position:"absolute",
      transformOrigin:"top left",transform:"scale("+scale+") translateY(-"+slice.top+"px)"});
    for(const {node,rect} of pieces){
      if(!rect.height||rect.bottom<=bounds.top+slice.top||rect.top>=bounds.top+slice.end)continue;
      const copy=node.cloneNode(true) as HTMLElement|SVGSVGElement;
      if(node instanceof SVGSVGElement){
        copy.setAttribute("width",String(bounds.width));copy.setAttribute("height",String(bounds.height));
      }else{
        Object.assign(copy.style,{position:"absolute",margin:"0",width:rect.width+"px",left:rect.left-bounds.left+"px",top:rect.top-bounds.top+"px"});
        const body=node.querySelector<HTMLElement>(".phrase-body");
        const twin=copy.querySelector<HTMLElement>(".phrase-body");
        if(body&&twin)twin.style.paddingInlineStart=getComputedStyle(body).paddingInlineStart;
      }
      copy.querySelectorAll("[tabindex],button").forEach(x=>x.setAttribute("tabindex","-1"));
      copy.querySelectorAll(".sf-hit").forEach(x=>x.classList.remove("sf-hit"));
      canvas.append(copy);
    }
    crop.append(canvas);
    const foot=el("div","proof-foot");
    foot.append(el("span","",credit),el("b","",(n+1)+" / "+slices.length));
    paper.append(heading,crop,foot);page.append(paper);
  }
  return {page,count:slices.length};
}

export function ReadingProof({area,title,credit,zh,close}:Props){
  const [wide,setWide]=useState(false);
  const [count,ready]=useState(0);
  const papers=useRef<HTMLDivElement>(null),back=useRef<HTMLButtonElement>(null);
  useLayoutEffect(()=>{
    const focus=document.activeElement;
    back.current?.focus();
    return ()=>{if(focus instanceof HTMLElement)focus.focus({preventScroll:true});};
  },[]);
  useLayoutEffect(()=>{
    let ignore=false;
    ready(0);
    async function build(){
      await document.fonts.ready;
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done))));
      if(ignore||!area.current||!papers.current)return;
      try{
        const {page,count}=render(area.current,title,credit,wide);
        papers.current.replaceChildren(page);papers.current.scrollTop=0;ready(count);
      }catch{ready(-1);}
    }
    void build();
    return ()=>{ignore=true;};
  },[wide,area,title,credit]);
  return <section role="dialog" aria-modal="true" className="reading-proof" data-wide={wide}
    aria-label={zh?"阅读版打印预览":"Reading print preview"} onKeyDown={e=>{
      if(e.key==="Escape"){e.preventDefault();close();}
      if(e.key==="Tab"){
        const buttons=e.currentTarget.querySelectorAll<HTMLButtonElement>("button:enabled");
        if(e.shiftKey&&document.activeElement===buttons[0]){e.preventDefault();buttons[buttons.length-1].focus();}
        else if(!e.shiftKey&&document.activeElement===buttons[buttons.length-1]){e.preventDefault();buttons[0].focus();}
      }
    }}>
    <div className="proof-tools">
      <button ref={back} onClick={close}>← {zh?"返回阅读":"Back"}</button>
      <strong>{zh?"阅读版预览":"Print layout"}</strong>
      <div role="group" aria-label={zh?"纸张方向":"Orientation"}>
        <button aria-pressed={!wide} onClick={()=>setWide(false)}>{zh?"A4 纵向":"Portrait"}</button>
        <button aria-pressed={wide} onClick={()=>setWide(true)}>{zh?"A4 横向":"Landscape"}</button>
      </div>
      <span role="status">{count>0?count+(zh?" 页":" pages"):count<0?(zh?"无法生成预览":"Preview unavailable"):"…"}</span>
      <button disabled={count<=0} className="primary" onClick={()=>window.print()}>{zh?"打印 / 保存 PDF":"Print / Save PDF"}</button>
    </div>
    <div ref={papers} className="proof-pages"/>
  </section>;
}
