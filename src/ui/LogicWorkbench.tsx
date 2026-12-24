import { previewGroup } from "../core/retarget.ts";
import { Locator, PassageProgress } from "./Locator.tsx";
import { useEffect, useMemo, useRef, useState } from "react";
import { available } from "../scripture/library.ts";
import { AlignmentDialog } from "./Parallel.tsx";
import { type Command, logicOf, outline, selection } from "../core/discourse.ts";
import { sourceOffset, type Editor } from "../core/editor.ts";
import { coordinate, fits, keys, relations } from "../core/relations.ts";
import { editionName } from "../core/scripture.ts";
import { sliceUnit, type Language } from "../core/phrases.ts";
import type { Change, Preferences, View } from "../preferences/preferences.ts";
import { LogicGraph, rowNames, tone } from "./LogicGraph.tsx";

type Props={
  finding:boolean;stopFind:()=>void;startIndex?:number;remember:(i:number)=>void;exitCalm:()=>void;
  editor:Editor; prefs:Preferences; change:Change; fontSize:number;
  apply:(op:Command,field?:string)=>{focus?:string}|null;
  addColumn:(lang:Language)=>Promise<void>;
  travel:(dir:"undo"|"redo")=>void; stopTyping:()=>void; busy:boolean;
};
export function LogicWorkbench({finding,stopFind,startIndex,remember,exitCalm,editor,prefs,change,fontSize,apply,travel,stopTyping,busy,addColumn}:Props) {
  const zh=prefs.language==="zh";
  const msg=(a:string,b:string)=>zh?a:b;
  const {project}=editor;
  const source=project.sources[0];
  const a=useMemo(()=>logicOf(project),[project]);
  const {spans,groups}=useMemo(()=>outline(a),[a]);
  const names=rowNames(project,a);
  const [manual,setView]=useState<View>();
  const [compact,setCompact]=useState(()=>matchMedia("(max-width:680px)").matches);
  useEffect(()=>{
    const media=matchMedia("(max-width:680px)");
    function update(){setCompact(media.matches);}
    media.addEventListener("change",update);
    return ()=>media.removeEventListener("change",update);
  },[]);
  const view=manual??(compact?"arc":"both");
  const initial=groups.filter(g=>g.relationId!==null).at(-1)??groups[0];
  const [row,setRow]=useState(()=>startIndex??(initial?spans.get(initial.id)!.first:0));
  const [picked,setPicked]=useState<number[]>([]);
  const [over,hover]=useState<number>();
  const preview=picked.length===1&&over!==undefined?previewGroup(a,picked[0],over):undefined;
  const [active,setActive]=useState<string|undefined>(initial?.id);
  const [expanded,setExpanded]=useState(project.sources.length===1);
  const [hidden,setHidden]=useState<string[]>([]);
  const [editing,setEditing]=useState<number>();
  const cell=editing===undefined?undefined:a.alignments[editing];
  const editingSource=cell?project.sources.find(s=>s.id===cell.targetSourceId):undefined;
  const book=source.verses[0].ref.book;
  const targets=project.sources.slice(1);
  const visible=targets.filter(s=>!hidden.includes(s.id));
  const options=(["zh","he","el","en"] as const).filter(lang=>source.id!==lang &&
    (available(lang).includes(book)||targets.some(s=>s.id===lang)));
  const pendingCells=a.alignments.filter(c=>!c.confirmed).length;
  function review(index:number){
    if(index<0 || busy)return;
    const target=a.alignments[index];
    setHidden(h=>h.filter(id=>id!==target.targetSourceId));
    setEditing(index);
  }
  const nextReview=a.alignments.findIndex((c,i)=>!c.confirmed && i!==editing);
  const [loading,setLoading]=useState(false);
  const [hint,setHint]=useState("");
  const host=useRef<HTMLDivElement>(null);
  const panel=useRef<HTMLDivElement>(null);
  const selected=Math.min(row,a.units.length-1);
  useEffect(()=>{remember(selected);},[selected,remember]);
  useEffect(()=>{
    if(startIndex===undefined)return;
    const f=requestAnimationFrame(()=>host.current?.querySelectorAll(".logic-row textarea")[startIndex]?.scrollIntoView({block:"center",inline:"nearest"}));
    return ()=>cancelAnimationFrame(f);
  },[]);
  const group=groups.find(g=>g.id===active)??groups[0];
  const relation=group?.relationId;
  const main=group?.children.findIndex(c=>c.role==="nucleus")??-1;
  const start=Math.min(...picked),end=Math.max(...picked);
  const spanName=(id:string)=>{
    const s=spans.get(id)!;
    return names[s.first]+(s.first===s.last?"":" – "+names[s.last]);
  };
  function choose(id:string){
    exitCalm();
    setActive(id);setPicked([]);setExpanded(true);setHint("");
    setRow(spans.get(id)?.first??0);
    requestAnimationFrame(()=>{
      if(panel.current)panel.current.scrollTop=0;
      if(matchMedia("(max-width:900px)").matches)panel.current?.scrollIntoView({block:"nearest"});
    });
  }
  function point(i:number){
    hover(undefined);
    setHint("");setRow(i);
    if(picked.length===1 && picked[0]===i){setPicked([]);return;}
    if(picked.length!==1){setPicked([i]);return;}
    const range=[picked[0],i];
    const exact=groups.find(g=>spans.get(g.id)!.first===Math.min(...range)&&spans.get(g.id)!.last===Math.max(...range));
    if(exact){choose(exact.id);return;}
    setPicked(range);
    try {selection(a,Math.min(...range),Math.max(...range));}
    catch {setHint(msg("请选取连续的完整组，不能只圈入一组的一部分。","Choose complete adjacent siblings, without cutting through an existing group."));}
  }
  function cancel(){hover(undefined);setPicked([]);setHint("");}
  function makeGroup(){
    if(picked.length!==2)return;
    const result=apply({type:"group",first:start,last:end});
    if(result?.focus){choose(result.focus);setRow(start);}
  }
  function divide(i:number,offset?:number){
    const u=a.units[i];
    if(offset===undefined){
      const el=host.current?.querySelector<HTMLTextAreaElement>('[data-prop="'+u.id+'"]');
      if(!el || el.selectionStart!==el.selectionEnd){setHint(msg("请先放置光标。","Place the caret first."));return;}
      offset=sourceOffset(sliceUnit(project,u),el.selectionStart);
    }
    const result=apply({type:"divide",id:u.id,offset});
    if(!result)return;
    cancel();setRow(i+1);
    requestAnimationFrame(()=>{
      const el=host.current?.querySelector<HTMLTextAreaElement>('[data-prop="'+result.focus+'"]');
      el?.focus();el?.setSelectionRange(0,0);
    });
  }
  function action(dir:"undo"|"redo"){cancel();travel(dir);}
  const remaining=groups.filter(g=>!g.relationId).length;
  const groupsTitle=msg("关系组","Groups");
  const count=group?.children.length??0;
  const live=preview?names[preview.first]+" – "+names[preview.last]+" · "+(
    preview.status==="blocked"?msg("范围跨越了组的边界，请重选","Select complete groups"):
    preview.status==="existing"?msg("点击查看已有组","Click to inspect existing group"):
    (preview.last-preview.first+1)+msg(" 个命题，点击确定范围"," propositions, click to confirm range")):"";
  const tip=picked.length===1?msg("移动到末行编号预览，点击或按 Enter 选定","Preview with ↑ ↓ and confirm with Enter"):picked.length?
    names[start]+" – "+names[end]+" · "+(end-start+1)+msg(" 个命题"," propositions"):
    msg("依次点首、末行号选范围，点图上的标签编辑关系。","Choose the first and last row numbers. Select a diagram label to edit its relation.");
  return <div className="logic-work" ref={host} onKeyDown={e=>{
    if(e.nativeEvent.isComposing)return;
    const boundary=(e.target as HTMLElement).closest<HTMLButtonElement>(".logic-point");
    if(boundary&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&["ArrowUp","ArrowDown","Home","End"].includes(e.key)){
      e.preventDefault();
      const points=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>(".logic-point"));
      const to=e.key==="Home"?0:e.key==="End"?points.length-1:
        points.indexOf(boundary)+(e.key==="ArrowUp"?-1:1);
      points[to]?.focus({preventScroll:true});
      points[to]?.scrollIntoView({block:"nearest",inline:"nearest"});
      return;
    }
    if(e.key==="Escape" || ((e.ctrlKey||e.metaKey) && ["z","y"].includes(e.key.toLowerCase())))cancel();
    if(e.key==="Enter" && picked.length===2 && !hint && (e.target as HTMLElement).closest(".logic-point")){
      e.preventDefault();makeGroup();
    }
  }}>
    {finding&&<Locator project={project} units={a.units} names={names} analysis={a} columns={visible} zh={zh}
      close={stopFind} select={i=>{setRow(i);cancel();setActive(spans.get(a.units[i].id)?.parent);}} disabled={busy}/>}
    <div className="logic-bar">
      <div className="logic-switch" role="group" aria-label={msg("图形视图","Diagram view")}>
        {(["bracket","both","arc"] as const).map((v,i)=><button key={v} data-view={v}
          aria-pressed={v===view} onClick={()=>setView(v)}>{(zh?["括号","综合","弧线"]:["Brackets","Both","Arcs"])[i]}</button>)}
      </div>
      <button className="logic-divide" disabled={busy} onClick={()=>divide(selected)}>{msg("切分","Split")}</button>
      <button className="logic-join" disabled={busy||selected===a.units.length-1} onClick={()=>{
        if(apply({type:"join",id:a.units[selected].id}))cancel();
      }}>{msg("合并下行","Merge next")}</button>
      <span className="logic-rule"/>
      <button disabled={!editor.past.length||busy} onClick={()=>action("undo")}>{msg("撤销","Undo")}</button>
      <button disabled={!editor.future.length||busy} onClick={()=>action("redo")}>{msg("重做","Redo")}</button>
      <div className="spacer"/>
      <button disabled={prefs.font<=14} aria-label={msg("缩小字号","Smaller text")} onClick={()=>change({font:prefs.font-1})}>−</button>
      <output>{prefs.font} px</output>
      <button disabled={prefs.font>=30} aria-label={msg("增大字号","Larger text")} onClick={()=>change({font:prefs.font+1})}>+</button>
      <button className="logic-toggle" aria-pressed={expanded} onClick={()=>{
        if(matchMedia("(max-width:900px)").matches){
          setExpanded(true);
          requestAnimationFrame(()=>panel.current?.scrollIntoView({block:"start"}));
        }else setExpanded(!expanded);
      }}>{msg("关系面板","Relations")}</button>
    </div>
    {a.units.length>=12&&<PassageProgress zh={zh} logic title={project.title} names={names}/>}
    <div className="logic-layout">
      <main className="logic-main">
        <div className="logic-heading">
          <h1><bdi>{project.title}</bdi></h1>
          <span>{source.credit?editionName(source.id as Language):source.id.toUpperCase()}</span>
          <small>{a.units.length}{msg(" 个命题"," propositions")} · {groups.length}{msg(" 个关系组"," groups")}
            {remaining>0?" · "+remaining+msg(" 待定"," unset"):""}</small>
        </div>
        {source.credit&&<section className="parallel-tools" aria-label={msg("对照译本","Parallel texts")}>
          <b>{msg("对照译本","Parallel texts")}</b>
          {options.map(lang=>{
            const added=targets.some(s=>s.id===lang);
            const shown=added&&!hidden.includes(lang);
            const title=(added?(shown?msg("隐藏","Hide"):msg("显示","Show")):msg("添加","Add"))+" "+editionName(lang);
            return <button key={lang} data-column={lang} disabled={busy||loading||(!added&&targets.length>=2)} aria-pressed={shown}
              title={title} aria-label={title} onClick={async()=>{
                setHidden(shown?[...hidden,lang]:hidden.filter(x=>x!==lang));
                if(!added){
                  setLoading(true);
                  try{await addColumn(lang);}finally{setLoading(false);}
                  setExpanded(false);
                }
              }}>{shown?"✓ ":added?"○ ":"＋ "}{editionName(lang)}</button>;
          })}
          <span role="status">{targets.length?
            (pendingCells?pendingCells+msg(" 处待核对"," to review"):msg("已全部确认","All confirmed"))+
            msg(" · 点译文调整对齐"," · Select text to align"):
            msg("按节号初排，逐行核对","Match by verse, then review")}</span>
          {pendingCells>0&&<button className="review-next" disabled={busy}
            onClick={()=>review(nextReview)}>{msg("逐项核对","Review")} →</button>}
        </section>}
        <label className="logic-summary">{msg("中心思想","Main idea")}
          <input dir="auto" maxLength={2000} value={a.summary??""} disabled={busy} onBlur={stopTyping}
            placeholder={msg("用一句话概括这段经文…","Summarize this passage…")}
            onChange={e=>apply({type:"summary",text:e.target.value},"summary")}/>
        </label>
        <div className="pick-strip" data-choosing={picked.length>0}>
          <span role="status" className={hint||preview?.status==="blocked"?"error":""}>{hint||live||tip}</span>
          {picked.length>0&&<button onClick={cancel}>{msg("取消","Cancel")}</button>}
          <button disabled={busy||picked.length!==2||!!hint} className="make-group primary" onClick={makeGroup}>{msg("组成一组","Group")}</button>
        </div>
        {cell&&editingSource&&<AlignmentDialog key={editing} next={nextReview>=0?()=>review(nextReview):undefined} src={editingSource} cell={cell} zh={zh} size={prefs.font}
          a={a} names={names} project={project} close={()=>setEditing(undefined)}
          apply={op=>{const ok=!!apply(op);if(ok)cancel();return ok;}}/>}
        <LogicGraph preview={preview} hover={(n,leaving)=>hover(current=>leaving===undefined||current===leaving?n:current)} columns={visible} baseSize={prefs.font} open={review} project={project} a={a} selected={selected} active={group?.id} picked={picked}
          size={fontSize} spacing={prefs.spacing+(source.id==="he"?.22:.06)} view={view} zh={zh} names={names}
          choose={choose} point={point} focus={i=>{setRow(i);cancel();}} divide={divide} cancel={cancel}/>
        <p className="logic-help">{msg("Enter 在光标处切分。★ 表示本组主项。短语分析中的原有标注会保留。","Enter splits at the caret. ★ indicates the main member. Phrase annotations are preserved.")}</p>
        {source.credit&&<details className="logic-credit"><summary>{msg("经文来源","Source")}</summary>{project.sources.map(s=><p key={s.id}>{s.credit}</p>)}</details>}
      </main>
      {expanded&&<section ref={panel} className="logic-panel" aria-label={msg("逻辑关系","Logical relation")}>
        <div className="logic-panel-heading"><h2>{msg("逻辑关系","Logical relation")}</h2>
          {group&&<b>{spanName(group.id)}</b>}
          <button className="back-to-group" onClick={()=>{
            const target=host.current?.querySelectorAll(".logic-row")[group?spans.get(group.id)!.first:selected];
            target?.scrollIntoView({block:"center",inline:"nearest"});
          }}>{msg("返回经文","Passage")} ↑</button>
        </div>
        {!group?<div className="logic-empty">
          <h3>{msg("建立第一组","Make a group")}</h3>
          <ol><li>{msg("需要分句时，在经文中点击并按 Enter。","Place the caret and press Enter to split.")}</li>
          <li>{msg("点击两端的行号，选中连续命题。","Click the first and last numbers.")}</li>
          <li>{msg("点「组成一组」，再选关系和主项。","Click Group and choose the relation and main member.")}</li></ol>
          <p>{msg("建立外层组时，把已有组的全部行选进来。","Select whole groups when nesting.")}</p>
        </div>:<>
          <div className="logic-members">
            {group.children.map(({nodeId,role},i)=>{
              const span=spans.get(nodeId)!;
              const text=sliceUnit(project,a.units[span.first]);
              return <button key={nodeId} className="logic-member" aria-pressed={role==="nucleus"}
                disabled={busy||!relation||coordinate(relation)||relation==="bilateral"}
                onClick={()=>apply({type:"relation",id:group.id,value:relation,main:i})}>
                <span>{role==="nucleus"?msg("★ 主","★ Main"):role==="dependent"?msg("次","Sub"):role==="peer"?msg("并列","Peer"):"·"}</span>
                <b>{spanName(nodeId)}</b><bdi title={text} lang={source.id}>{text}</bdi>
              </button>;
            })}
          </div>
          <div className="relation-intro">
            <b>{relation?relations[relation][zh?0:1]:msg("待定","Unset")}</b>
            {relation&&!coordinate(relation)&&relation!=="bilateral"&&<button className="flip" disabled={busy}
              onClick={()=>apply({type:"relation",id:group.id,value:relation,main:main===0?1:0})}>{msg("交换主次","Swap roles")} ⇄</button>}
          </div>
          <p className="logic-definition">{relation?relations[relation][zh?3:4]:count>2?
            msg("多项可选并列、递进、选择。三项还可选双向依据。","Use a coordinate relation or a three-member shared ground."):
            msg("选择关系，再点上方成员指定主项。","Choose a relation and click a member above to mark it as main.")}</p>
          <div className="logic-choices">
            {keys.map(id=><button key={id} className="relation-option" data-value={id} data-tone={tone(id)}
              disabled={busy||!fits(id,count)} aria-pressed={relation===id}
              title={relations[id][zh?3:4]} onClick={()=>apply({type:"relation",id:group.id,value:id})}>
              {relations[id][zh?0:1]}</button>)}
          </div>
          <div className="logic-actions">
            <button disabled={busy||!relation} onClick={()=>apply({type:"relation",id:group.id,value:null})}>{msg("清除关系","Clear relation")}</button>
            <button className="ungroup" disabled={busy} onClick={()=>{
              const result=apply({type:"ungroup",id:group.id});
              if(result){cancel();setActive(result.focus);}
            }}>{msg("拆开本组","Ungroup")}</button>
          </div>
          <label className="group-note">{msg("关系笔记","Group note")}
            <textarea dir="auto" maxLength={2000} rows={2} disabled={busy} value={group.note??""}
              placeholder={msg("哪些词支持这个判断？","What supports this reading?")}
              onBlur={stopTyping} onChange={e=>apply({type:"note",id:group.id,text:e.target.value},group.id)}/>
          </label>
          <h3>{groupsTitle} · {groups.length}</h3>
          {groups.map(g=><button key={g.id} className="group-jump" data-id={g.id}
            aria-pressed={group.id===g.id} onClick={()=>{
              choose(g.id);
              host.current?.querySelector('[data-node="'+g.id+'"]')?.scrollIntoView({block:"nearest",inline:"nearest"});
            }}>
            <b>{spanName(g.id)}</b>
            <span>{g.relationId?relations[g.relationId][zh?0:1]:msg("待定","Unset")}</span>
          </button>)}
        </>}
      </section>}
    </div>
  </div>;
}
