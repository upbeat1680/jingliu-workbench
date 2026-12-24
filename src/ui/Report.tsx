import {useEffect,useLayoutEffect,useMemo,useRef,useState} from "react";
import type {PhraseProject} from "../core/phrases.ts";
import {fonts,sheets,type Sheet,type Shape,type PrintSettings} from "../layout/report.ts";

function draw(node:Shape,i:number){
  if(node.kind==="box")return <rect key={i} x={node.x} y={node.y} width={node.w} height={node.h} fill={node.fill}/>;
  if(node.kind==="path")return <path key={i} d={node.d} stroke={node.ink} strokeWidth={node.width} fill="none"
    strokeLinejoin="round" transform={"translate("+node.dx+" "+node.dy+")"}/>;
  return <text key={i} xmlSpace="preserve" x={node.x} y={node.y} lang={node.lang==="ui"?undefined:node.lang}
    style={{whiteSpace:"pre",unicodeBidi:"isolate"}} fontSize={node.size} fontWeight={node.bold?600:400}
    fontFamily={fonts[node.lang]} direction={node.lang==="he"?"rtl":"ltr"} fill={node.ink}>{node.value}</text>;
}
function visible(p:Sheet){
  return p.body.filter(n=>n.kind==="path"||n.kind==="box"&&n.y+n.h>p.offset&&n.y<p.offset+p.height||
    n.kind==="text"&&n.y>=p.offset&&n.y<p.offset+p.height);
}
function Paper({page:p}:{page:Sheet}){
  return <svg width={p.w} height={p.h} viewBox={"0 0 "+p.w+" "+p.h} xmlns="http://www.w3.org/2000/svg">
    <rect width={p.w} height={p.h} fill="#ffffff"/>
    {p.fixed.map(draw)}
    {p.height>0&&<svg y={p.top} width={p.w} height={p.height} overflow="hidden" viewBox={"0 "+p.offset+" "+p.w+" "+p.height}>
      {visible(p).map(draw)}
    </svg>}
  </svg>;
}
function font(lang:string,size:number,bold:boolean){
  return (bold?"600 ":"400 ")+size+"px "+fonts[lang];
}
async function png(p:Sheet){
  const canvas=document.createElement("canvas");
  canvas.width=p.w*3;canvas.height=p.h*3;
  const ctx=canvas.getContext("2d")!;
  ctx.scale(3,3);ctx.fillStyle="#ffffff";ctx.fillRect(0,0,p.w,p.h);
  function paint(n:Shape){
    if(n.kind==="path"){
      ctx.save();ctx.translate(n.dx,n.dy);ctx.strokeStyle=n.ink;ctx.lineWidth=n.width;ctx.lineJoin="round";
      ctx.stroke(new Path2D(n.d));ctx.restore();
    }else if(n.kind==="box"){
      ctx.fillStyle=n.fill;ctx.fillRect(n.x,n.y,n.w,n.h);
    }else{
      ctx.font=font(n.lang,n.size,n.bold);ctx.fillStyle=n.ink;ctx.direction=n.lang==="he"?"rtl":"ltr";
      ctx.textAlign="start";ctx.fillText(n.value,n.x,n.y);
    }
  }
  p.fixed.forEach(paint);
  ctx.beginPath();ctx.rect(0,p.top,p.w,p.height);ctx.clip();ctx.translate(0,p.top-p.offset);
  visible(p).forEach(paint);
  return new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("png")),"image/png"));
}
type Props={project:PhraseProject;logic:boolean;zh:boolean;close:()=>void};
export function Report({project,logic,zh,close}:Props){
  const t=(a:string,b:string)=>zh?a:b;
  const [portrait,rotate]=useState(false);
  const [scale,zoom]=useState(1);
  const [notes,annotate]=useState(true);
  const [view,mode]=useState<PrintSettings["view"]>(()=>document.querySelector(".logic-switch [data-view=arc][aria-pressed=true]")?"arc":
    document.querySelector(".logic-switch [data-view=bracket][aria-pressed=true]")?"bracket":"both");
  const [position,go]=useState(0);
  const [notice,setNotice]=useState("");
  const [ready,setReady]=useState(false);
  const ref=useRef<HTMLDivElement>(null);
  const toolbar=useRef<HTMLButtonElement>(null);
  useLayoutEffect(()=>{
    const before=document.activeElement;
    toolbar.current?.focus();
    document.fonts.ready.then(()=>setReady(true));
    return ()=>{if(before instanceof HTMLElement)before.focus();};
  },[]);
  const pages=useMemo(()=>{
    if(!ready)return [];
    try{
      const ctx=document.createElement("canvas").getContext("2d")!;
      return sheets(project,{logic,zh,scale,portrait,notes,view},(s,lang,size,bold)=>{
        ctx.font=font(lang,size,bold);
        return ctx.measureText(s).width;
      });
    }catch{return [];}
  },[project,logic,zh,scale,portrait,notes,view,ready]);
  const idx=Math.max(0,Math.min(position,pages.length-1));
  useEffect(()=>{ref.current?.scrollTo(0,0);setNotice("");},[idx,pages]);
  async function download(ext:"svg"|"png"){
    try{
      const svg=ref.current!.querySelector(".sheet.current svg")!;
      const blob=ext==="png"?await png(pages[idx]):new Blob([new XMLSerializer().serializeToString(svg)],{type:"image/svg+xml;charset=utf-8"});
      const link=document.createElement("a");
      link.href=URL.createObjectURL(blob);
      link.download="ScriptureFlow-"+(logic?"logic":"phrases")+"-"+String(idx+1).padStart(2,"0")+"."+ext;
      try{link.click();}finally{setTimeout(()=>URL.revokeObjectURL(link.href),60000);}
      setNotice(t("已请求下载当前页，请核对文件。","Download requested. Check your file."));
    }catch{setNotice(t("导出失败，请改用打印。","Export failed. Try printing."));}
  }
  return <section role="dialog" aria-modal="true" aria-label={t("导出预览","Export preview")} className={"report "+(portrait?"vertical":"horizontal")}
    onKeyDown={e=>{
      e.stopPropagation();
      if(e.key==="Escape")close();
      if((e.metaKey||e.ctrlKey)&&["o","s"].includes(e.key.toLowerCase()))e.preventDefault();
      if(e.key==="Tab"){
        const buttons=e.currentTarget.querySelectorAll<HTMLElement>("button:enabled,input:enabled,select:enabled,[tabindex='0']");
        const first=buttons[0],last=buttons[buttons.length-1];
        if(e.shiftKey&&e.target===first){e.preventDefault();last.focus();}
        else if(!e.shiftKey&&e.target===last){e.preventDefault();first.focus();}
      }
    }}>
    <section className="report-tools">
      <button className="dismiss" ref={toolbar} onClick={close}>← {t("返回编辑","Back")}</button>
      <h2>{logic?t("逻辑分析","Logic"):t("短语分析","Phrases")} · {t("导出预览","Export")}</h2>
      <span className="spacer"/>
      <button className="get-svg" disabled={!pages.length} onClick={()=>void download("svg")}>{t("本页","Page")} SVG</button>
      <button className="get-png" disabled={!pages.length} onClick={()=>void download("png")}>{t("本页","Page")} PNG ×3</button>
      <button disabled={!pages.length} className="primary print-pages" onClick={()=>window.print()}>{t("打印全部 / PDF","Print all / PDF")}</button>
    </section>
    <section className="report-tools secondary">
      <select aria-label={t("纸张方向","Orientation")} value={portrait?"v":"h"} onChange={e=>{rotate(e.target.value==="v");go(0);}}>
        <option value="h">A4 {t("横向","landscape")}</option><option value="v">A4 {t("纵向","portrait")}</option>
      </select>
      <select aria-label={t("正文字号","Text scale")} value={scale} onChange={e=>{zoom(+e.target.value);go(0);}}>
        {[.85,1,1.15,1.3].map(n=><option key={n} value={n}>{t("正文","Text")} {Math.round(n*100)}%</option>)}
      </select>
      {logic&&<select aria-label={t("图形视图","Diagram view")} value={view} onChange={e=>{mode(e.target.value as PrintSettings["view"]);go(0);}}>
        <option value="both">{t("综合","Both")}</option><option value="bracket">{t("括号","Brackets")}</option><option value="arc">{t("弧线","Arcs")}</option>
      </select>}
      <label><input type="checkbox" checked={notes} onChange={e=>annotate(e.target.checked)}/>{t("附笔记","Notes")}</label>
      <span className="spacer"/>
      <button className="prev-sheet" disabled={idx===0} onClick={()=>go(idx-1)}>{t("上一页","Previous")}</button>
      <output>{pages.length?idx+1:0} / {pages.length}</output>
      <button className="next-sheet" disabled={idx+1>=pages.length} onClick={()=>go(idx+1)}>{t("下一页","Next")}</button>
    </section>
    <div ref={ref} className="papers" tabIndex={0}>
      {pages.map((p,i)=><section key={i} className={"sheet"+(i===idx?" current":"")}><Paper page={p}/></section>)}
    </div>
    <p role="status">{notice||(ready&&!pages.length?t("生成预览失败。","Preview unavailable."):
      t("打印时选择「另存为 PDF」。逻辑图包含项目内所有译本，来源见末页。","Choose Save as PDF when printing. Logic includes all project editions. Sources appear at the end."))}</p>
  </section>;
}
