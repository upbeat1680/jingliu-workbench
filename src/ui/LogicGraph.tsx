import type {previewGroup} from "../core/retarget.ts";
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { ParallelCell } from "./Parallel.tsx";
import type { LogicAnalysis, Relation, Source } from "../core/model.ts";
import { forest } from "../core/tree.ts";
import { outline } from "../core/discourse.ts";
import { coordinate, relations } from "../core/relations.ts";
import { depthOf, diagram, type RowBox, type Side } from "../layout/diagram.ts";
import { sliceUnit, type PhraseProject } from "../core/phrases.ts";
import { sourceOffset } from "../core/editor.ts";
import { citation } from "../core/scripture.ts";
import type {View} from "../preferences/preferences.ts";

export function tone(r:Relation|null) {
  if (!r) return "pending";
  if (coordinate(r)) return "peer";
  if (["explanation","comparison","answer","manner","contrast"].includes(r))return "clarify";
  if (["purpose","result","ground","inference","bilateral"].includes(r))return "reason";
  return "setting";
}

type Props={
  preview:ReturnType<typeof previewGroup>;hover:(n?:number,leaving?:number)=>void;
  columns:Source[];baseSize:number;open:(index:number)=>void;
  project:PhraseProject; a:LogicAnalysis; active?:string; selected:number; picked:number[]; view:View;
  zh:boolean; size:number; spacing:number; names:string[];
  choose:(id:string)=>void; point:(index:number)=>void; focus:(index:number)=>void;
  divide:(index:number,offset:number)=>void; cancel:()=>void;
};

export function rowNames(project:PhraseProject,a:Pick<LogicAnalysis,"units">) {
  const source=project.sources[0];
  const parts=new Map<number,number[]>();
  a.units.forEach((u,i)=>{
    for(const s of u.spans){
      const ids=parts.get(s.verseIndex)??[];
      ids.push(i);parts.set(s.verseIndex,ids);
    }
  });
  return a.units.map((u,i)=>{
    const first=u.spans[0].verseIndex,last=u.spans[u.spans.length-1].verseIndex;
    const indices=parts.get(first)!;
    const part=indices.indexOf(i);
    const suffix=indices.length>1&&first===last?(part<26?String.fromCharCode(97+part):"·"+(part+1)):"";
    return source.credit ? citation(source.verses[first].ref,source.verses[last].ref)+suffix : String(i+1);
  });
}

const lane=86;
export function LogicGraph({preview,hover,columns,baseSize,open,project,a,active,view,selected,picked,zh,size,spacing,names,choose,point,focus,divide,cancel}:Props) {
  const source=project.sources[0],roots=forest(a),depth=depthOf(roots);
  const width=depth?depth*lane+lane/2:0;
  const {spans}=outline(a);
  const activeRange=active?spans.get(active):undefined;
  const columnKey=columns.map(s=>s.id).join("/");
  const body=useRef<HTMLDivElement>(null);
  const [rows,setRows]=useState(new Map<string,RowBox>());
  useLayoutEffect(()=>{
    const host=body.current!;
    let alive=true;
    function measure(){
      if(!alive)return;
      const boxes=Array.from(host.querySelectorAll<HTMLElement>(".logic-row"));
      const fields=boxes.map(el=>el.querySelector("textarea")!);
      for(const el of fields)el.style.height="auto";
      const heights=fields.map(el=>el.scrollHeight);
      fields.forEach((el,i)=>el.style.height=heights[i]+2+"px");
      const top=host.getBoundingClientRect().top;
      const next=new Map<string,RowBox>();
      for(const el of boxes) {
        const rect=el.getBoundingClientRect();
        if(rect.height<1)return;
        next.set(el.dataset.id!,{top:rect.top-top,bottom:rect.bottom-top});
      }
      setRows(next);
    }
    measure();
    const observer=new ResizeObserver(measure);observer.observe(host);
    document.fonts.ready.then(measure);
    document.fonts.addEventListener("loadingdone",measure);
    return ()=>{alive=false;observer.disconnect();document.fonts.removeEventListener("loadingdone",measure);};
  },[a,view,size,spacing,zh,columnKey]);
  function side(kind:Side) {
    if(!width || view!==kind&&view!=="both")return null;
    // Never feed geometry from the preceding edit into a new tree.
    if(rows.size!==a.units.length || a.units.some(u=>!rows.has(u.id)))
      return <div style={{width}}/>;
    const {marks}=diagram(roots,rows,kind,lane);
    return <div className={"logic-plot "+kind} style={{width}} aria-label={kind==="bracket"?(zh?"括号":"Brackets"):(zh?"弧线":"Arcs")}>
      <svg aria-hidden="true">
        {marks.map(mark=><g key={mark.id} data-group={mark.id} data-tone={tone(mark.relation)} data-on={active===mark.id}>
          {mark.paths.map((d,i)=><path d={d} key={i}/>)}
        </g>)}
      </svg>
      {marks.map(({id,x,y,relation})=>{
        const span=spans.get(id)!;
        const name=relation?relations[relation][zh?0:1]:(zh?"待定":"Unset");
        const title=names[span.first]+" – "+names[span.last]+" · "+name;
        return <button key={id} className="logic-chip" data-node={id} data-tone={tone(relation)}
          aria-pressed={active===id} style={{left:x,top:y}} title={title} aria-label={title} onClick={()=>choose(id)}>
          {span.role==="nucleus"&&<i>★</i>}{relation&&!zh?relations[relation][2]:name}
        </button>;
      })}
    </div>;
  }
  function inRange(i:number){
    return picked.length ? i>=Math.min(...picked)&&i<=Math.max(...picked)
      : !!activeRange && i>=activeRange.first && i<=activeRange.last;
  }
  const rowIndex=new Map(a.units.map((u,i)=>[u.id,i]));
  const min=(view==="arc"?234:300)+columns.length*212+width*(view==="both"?2:1);
  return <div className="logic-scroll" tabIndex={0} aria-label={zh?"命题与关系图":"Proposition diagram"}>
    <div className="logic-board" style={{minWidth:min,"--lane":width+"px"} as CSSProperties}>
      {side("bracket")}
      <div className="logic-rows" ref={body} data-long-refs={names.some(name=>name.length>=6)} data-parallel={columns.length>0}
        style={columns.length?{display:"grid",gridTemplateColumns:"minmax(0,1.23fr) repeat("+columns.length+",minmax(0,1fr))"}:undefined}>
        {a.units.map((u,i)=>{
          const role=spans.get(u.id)?.role;
          const text=sliceUnit(project,u);
          const main=role==="nucleus";
          return <div key={u.id} className="logic-row" style={columns.length?{gridColumn:1,gridRow:i+1}:undefined} data-id={u.id} data-preview={preview&&i>=preview.first&&i<=preview.last?preview.status:undefined} data-active={inRange(i)} data-current={selected===i}>
            <button className="logic-point" aria-pressed={picked.includes(i)}
              onPointerMove={()=>{if(picked.length===1)hover(i);}} onPointerLeave={()=>hover(undefined,i)}
              onFocus={()=>{if(picked.length===1)hover(i);}} onBlur={()=>hover(undefined,i)} title={zh?"选择分组边界":"Select range boundary"}
              aria-label={(zh?"选取命题 ":"Select proposition ")+names[i]} onClick={()=>point(i)}>
              <i/>{names[i]}
            </button>
            <textarea rows={1} value={text} aria-label={(zh?"命题 ":"Proposition ")+names[i]} aria-readonly="true"
              data-prop={u.id} dir={source.direction} lang={source.id} spellCheck={false} inputMode="none"
              style={{fontSize:size,lineHeight:spacing}} onFocus={()=>focus(i)} onChange={()=>{}}
              onBeforeInput={e=>e.preventDefault()} onCut={e=>e.preventDefault()} onPaste={e=>e.preventDefault()} onDrop={e=>e.preventDefault()}
              onClick={e=>{if((e.ctrlKey||e.metaKey)&&e.detail===1)divide(i,sourceOffset(text,e.currentTarget.selectionStart));}}
              onKeyDown={e=>{
                if(e.nativeEvent.isComposing)return;
                if(e.key==="Escape"){cancel();return;}
                if(e.key==="Enter"){
                  e.preventDefault();
                  const f=e.currentTarget;
                  if(f.selectionStart===f.selectionEnd)divide(i,sourceOffset(text,f.selectionStart));
                }
              }}/>
            <span className="logic-role" data-role={role} title={main?(zh?"本组主项":"Main member"):""}>
              {main?"★":role==="dependent"?(zh?"次":"S"):role==="peer"?(zh?"并":"="):""}
            </span>
          </div>;
        })}
        {a.alignments.map((cell,i)=>{
          const col=columns.findIndex(s=>s.id===cell.targetSourceId);
          return col<0?null:<ParallelCell key={cell.targetSourceId+":"+cell.unitIds[0]} src={columns[col]}
            cell={cell} col={col+2} start={rowIndex.get(cell.unitIds[0])!} zh={zh} size={baseSize} open={()=>open(i)}/>;
        })}
      </div>
      {side("arc")}
    </div>
  </div>;
}
