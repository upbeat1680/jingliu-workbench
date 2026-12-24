import { useLayoutEffect, useRef } from "react";
import { maxLabel, maxMemo, type MarkOp } from "../core/marks.ts";
import type { ArrowKind, LineStyle, Unit } from "../core/model.ts";

export const labels = {
  zh:{
    show:"标注", title:"短语标注", done:"完成", line:"短语", many:"批量分类", count:"已选", items:"行",
    relation:"关系", category:"分类", note:"注释", style:"箭头样式", caption:"指代说明", reset:"恢复默认",
    relations:["原因","目的","方式","结果","条件","让步","解释","对比"],
    classes:["主句","从句","修饰语","并列项"], mixed:"多种分类", other:"自定义", clear:"清除",
    hint:"记录观察、问题或释经依据…", noArrow:"画出箭头后，可在这里调整线条。", parent:"依附", ref:"指代",
    colors:["琥珀","青绿","蓝","紫","朱红","石墨"], custom:"自选颜色", palette:"颜色",
    pattern:"线型", patterns:["实线","虚线","点线"], weight:"粗细", weights:["细","中","粗"],
    range:"选中行将使用同一分类，关系和注释保持不变。", details:"编辑标注", styleRef:"编辑指代线",
    editing:"结束画线后可编辑标注。", prompt:"选预设或输入名称", keyboard:"修改即时生效，可撤销",
  },
  en:{
    show:"Annotate",title:"Annotations",done:"Done",line:"Phrase",many:"Classify rows",count:"Selected",items:"rows",
    relation:"Relation",category:"Category",note:"Notes",style:"Arrow style",caption:"Reference label",reset:"Reset",
    relations:["Reason","Purpose","Means","Result","Condition","Concession","Explanation","Contrast"],
    classes:["Main","Clause","Modifier","Parallel"],mixed:"Mixed categories",other:"Custom",clear:"Clear",
    hint:"Observations, questions or reasons…",noArrow:"Draw an arrow to edit its style.",parent:"Parent",ref:"Word link",
    colors:["Amber","Teal","Blue","Purple","Red","Slate"],custom:"Custom color",palette:"Color",
    pattern:"Pattern",patterns:["Solid","Dashed","Dotted"],weight:"Weight",weights:["Thin","Medium","Bold"],
    range:"The selected rows share this category. Relations and notes stay intact.",details:"Edit annotation",styleRef:"Edit word link",
    editing:"Finish drawing to edit annotations.",prompt:"Choose or enter a name",keyboard:"Applied immediately · Undo available",
  }
};

export type LineChoice = {target:"parent"|number; title:string; kind:ArrowKind; style?:LineStyle; caption?:string};
type Props = {
  lang:"zh"|"en"; row:number; units:Unit[]; batch:boolean; narrow:boolean;
  lines:LineChoice[]; target:number|"parent"; select:(value:number|"parent")=>void;
  close:()=>void; change:(op:MarkOp,group?:string)=>void; stopTyping:()=>void;
  error?:string; drawing:boolean; disabled:boolean;
};
export const palette=["#b07004","#087860","#3064bc","#8546b3","#c04245","#536579"];
const patterns=["solid","dash","dot"] as const;
const weights=["thin","medium","bold"] as const;

export function MarkPanel({lang,row,units,batch,narrow,lines,target,select,close,change,stopTyping,error,drawing,disabled}:Props) {
  const t=labels[lang],marks=units[0].marks??{};
  const active=lines.find(l=>l.target===target)??lines[0];
  const style=active?.style??{};
  const custom=style.color && !palette.includes(style.color)?style.color:undefined;
  const dialog=useRef<HTMLDialogElement>(null);
  useLayoutEffect(()=>{
    const d=dialog.current;
    if(!d)return;
    d.showModal();
    return ()=>d.close();
  },[narrow]);
  const mixed=units.some(u=>u.marks?.category!==marks.category);
  function line(next:LineStyle) {
    change({type:"line",target:active.target,style:next});
  }
  function tokens(field:"relation"|"category", words:string[]) {
    const multiple=field==="category" && mixed;
    const value=multiple?"":marks[field]??"";
    function update(text:string,typing=false) {
      change(batch ? {type:"classify",ids:units.map(u=>u.id),text} : {type:"mark",field,text},typing?field:undefined);
    }
    return <section className={"mark-set "+field}>
      <div className="mark-label"><b>{t[field]}</b>
        {(value||multiple) && <button type="button" className="clear-mark" onClick={()=>update("")}>{t.clear}</button>}
      </div>
      <div className="mark-presets">{words.map(w=><button key={w} aria-pressed={w===value}
        onClick={()=>update(w===value?"":w)}>{w}</button>)}</div>
      <input type="text" aria-label={t[field]} maxLength={maxLabel} value={value} dir="auto"
        placeholder={multiple?t.mixed:t.prompt} onChange={e=>update(e.target.value,true)}/>
    </section>;
  }
  const body=<>
    <div className="mark-heading"><h2>{batch?t.many:t.title}</h2>
      <span>{batch?t.count+" "+units.length+" "+t.items:t.line+" "+row}</span>
      <button type="button" onClick={close} aria-label={t.done} title={t.done}>{narrow?t.done:"×"}</button>
    </div>
    {error && <p role="alert" className="error">{error}</p>}
    {drawing ? <p className="mark-hint">{t.editing}</p> :
    <fieldset className="mark-controls" disabled={disabled} onBlur={()=>stopTyping()}>
      {batch && <p className="mark-hint">{t.range}</p>}
      {!batch && tokens("relation",t.relations)}
      {tokens("category",t.classes)}
      {!batch && <>
        <section className="mark-set stroke-set">
          <div className="mark-label"><b>{t.style}</b>
            {active && <button type="button" disabled={!active.style} onClick={()=>line({})} className="reset-line">{t.reset}</button>}
          </div>
          {!active ? <p>{t.noArrow}</p> : <>
            <select aria-label={t.style} value={active.target} onChange={e=>select(e.target.value==="parent"?"parent":Number(e.target.value))}>
              {lines.map(l=><option key={l.target} value={l.target}>{l.title}</option>)}
            </select>
            {active.target!=="parent" && <input type="text" maxLength={maxLabel} dir="auto" aria-label={t.caption}
              placeholder={t.caption} value={active.caption??""} onChange={e=>change({type:"caption",
                index:Number(active.target),text:e.target.value},"ref"+active.target)}/>}
            <div className="mark-colors" role="group" aria-label={t.palette}>
              {palette.map((color,i)=><button type="button" key={color} aria-label={t.colors[i]} title={t.colors[i]}
                aria-pressed={style.color===color} onClick={()=>line({...style,color})}>
                <i style={{backgroundColor:color}}/></button>)}
              <label title={custom?t.custom+" "+custom:t.custom} data-custom={!!custom}>
                <input type="color" aria-label={t.custom} value={style.color??palette[0]}
                  onChange={e=>change({type:"line",target:active.target,style:{...style,color:e.target.value}},"color"+active.target)}/>
                <span aria-hidden="true" style={{backgroundColor:custom}}>{custom?"":"+"}</span>
              </label>
            </div>
            <div className="stroke-options" role="group" aria-label={t.pattern}>
              {patterns.map((v,i)=><button type="button" key={v} title={t.pattern+" · "+t.patterns[i]} aria-label={t.patterns[i]}
                aria-pressed={(style.pattern??"solid")===v} onClick={()=>{
                  const next={...style};
                  if(v==="solid")delete next.pattern;else next.pattern=v;
                  line(next);
                }}><svg width="40" height="10" aria-hidden="true"><path d="M2 5H38" stroke="currentColor" strokeWidth="2"
                  strokeLinecap="round" strokeDasharray={["none","7 5","1 5"][i]}/></svg></button>)}
            </div>
            <div className="stroke-options" role="group" aria-label={t.weight}>
              {weights.map((v,i)=><button key={v} aria-pressed={(style.weight??"medium")===v}
                onClick={()=>{
                  const next={...style};
                  if(v==="medium")delete next.weight;else next.weight=v;
                  line(next);
                }}>{t.weights[i]}</button>)}
            </div>
          </>}
        </section>
        <section className="mark-set memo-set">
          <div className="mark-label"><b>{t.note}</b><small>{marks.memo?.length??0} / {maxMemo}</small></div>
          <textarea aria-label={t.note} maxLength={maxMemo} dir="auto" placeholder={t.hint}
            rows={3} value={marks.memo??""} onChange={e=>change({type:"mark",field:"memo",text:e.target.value},"memo")}/>
        </section>
      </>}
      <small className="mark-hint">{t.keyboard}</small>
    </fieldset>}
  </>;
  return narrow ?
    <dialog className="mark-panel" aria-label={t.title} ref={dialog} onCancel={e=>{e.preventDefault();close();}}>{body}</dialog> :
    <section aria-label={t.title} className="mark-panel">{body}</section>;
}
