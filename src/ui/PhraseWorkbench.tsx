import {ReadingProof} from "./ReadingProof.tsx";
import {useCrossPen} from "./CrossPen.tsx";
import {stepPin} from "../core/spanTools.ts";
import "../styles/span-tools.css";
import {PenBar,PenGlyph} from "./PenBar.tsx";
import type {Pen} from "../core/pen.ts";
import {canBundle,members} from "../core/sets.ts";
import {TintPicker,useFreeLink} from "./StudyTools.tsx";
import {Fragment} from "react";
import {Ink,HeadingForm} from "./Decoration.tsx";
import {visualText,visualPin,logicalPin,logicalOffset} from "../core/decoration.ts";
import {PhraseActions,wordPopup,type Popup} from "./PhraseActions.tsx";
import { readingMarker } from "../layout/readingMarker.ts";
import { canPoint } from "../core/retarget.ts";
import { Locator, PassageProgress } from "./Locator.tsx";
import { rowNames } from "./LogicGraph.tsx";
import { correspondingRow } from "../core/locate.ts";
import { DraftLibrary,useDrafts } from "./DraftLibrary.tsx";
import { Report } from "./Report.tsx";
import { readVersion,type Draft } from "../persistence/drafts.ts";
import { LogicWorkbench } from "./LogicWorkbench.tsx";
import { logicOf, logicalEdit, type Command } from "../core/discourse.ts";
import { MarkPanel, labels, type LineChoice } from "./MarkPanel.tsx";
import type { MarkOp } from "../core/marks.ts";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { ProjectError, type Sample, type Source, type LineStyle, type ArrowKind, type Anchor } from "../core/model.ts";
import { edit, sourceOffset, startEditor, travel, type Edit, type Editor } from "../core/editor.ts";
import { ancestry, sliceUnit, type Language, type PhraseProject } from "../core/phrases.ts";
import { connections, moveDelta, toSource } from "../core/connections.ts";
import { isPhrase,maxBytes } from "../core/project.ts";
import { messages } from "../i18n/messages.ts";
import { phraseLabels } from "../i18n/phrasing.ts";
import { openProject, saveProject } from "../persistence/files.ts";
import { presets, type Preferences, type Change } from "../preferences/preferences.ts";
import { Icon } from "./Icon.tsx";

type Props = {
  initial: PhraseProject | null;
  prefs: Preferences;
  change: Change;
  leave: (project?: Sample) => void;
};
import { parallelSource } from "../scripture/library.ts";
import { example, logicExample, parallelExample } from "../scripture/example.ts";
import { PassagePicker } from "./PassagePicker.tsx";
import { PhraseGrip, ArrowTarget } from "./PhraseGesture.tsx";
import { marginForArrows } from "../layout/individual.ts";
import { DependencyLines } from "./DependencyLines.tsx";
import { fromVerses, citation, editionName } from "../core/scripture.ts";

function excerpt(text:string) {
  const clusters = new Intl.Segmenter("und",{granularity:"grapheme"}).segment(text);
  let result="", count=0;
  for (const {segment} of clusters) {
    if (++count>12) return result+"…";
    result+=segment;
  }
  return result;
}

export function PhraseWorkbench({ initial, prefs, change, leave }: Props) {
  const t = { ...messages[prefs.language], ...phraseLabels[prefs.language] };
  const m=labels[prefs.language];
  const [narrow,setNarrow]=useState(()=>matchMedia("(max-width: 1079px)").matches);
  const [panel,setPanel]=useState(!narrow);
  const [repin,setRepin]=useState<{index:number;side:"from"|"to"}>();
  const [chosen,setChosen]=useState<number|"parent">("parent");
  const typing=useRef<{field:string; project:PhraseProject}|null>(null);
  useEffect(()=>{
    const media=matchMedia("(max-width: 1079px)");
    const resize=()=>{setNarrow(media.matches);if(media.matches)setPanel(false);};
    media.addEventListener("change",resize);
    return ()=>media.removeEventListener("change",resize);
  },[]);
  const [session, setSession] = useState<Editor | null>(() => initial && startEditor(initial));
  const bytes=useMemo(()=>session?new TextEncoder().encode(JSON.stringify(session.project)).length:0,[session?.project]);
  const [logic,setLogic]=useState(!!initial?.analyses[1]);
  const [finding,setFinding]=useState(false);
  const [query,seed]=useState("");
  const [pen,setPen]=useState<Pen>();
  const lastPen=useRef<Pen>("sun");
  function startPen(){
    if(!session||logic||reading||pending||busy||layer||drawing||multi||drag||hidden)return;
    dismiss();setNotice(null);ink(undefined);setPen(lastPen.current);
    requestAnimationFrame(()=>row(selected)?.focus({preventScroll:true}));
  }
  function finishPen(){
    setPen(undefined);requestAnimationFrame(()=>row(selected)?.focus({preventScroll:true}));
  }
  const [brush,ink]=useState<LineStyle>();
  const [heading,editHeading]=useState<string>();
  const [popup,pop]=useState<Popup>();
  function find(show:boolean,text=""){seed(text);setFinding(show);}
  const [calm,concentrate]=useState(false);
  const [details,expand]=useState(false);
  const [lines,filterLines]=useState("individual");
  const previousLines=useRef("individual");
  function displayLines(next:string){
    if(next!=="references")previousLines.current=next;
    filterLines(next);
  }
  const logicRow=useRef<number|undefined>(undefined);
  const [revision,bump]=useState(0);
  const [saved, setSaved] = useState(initial);
  const [downloaded, setDownloaded] = useState<PhraseProject | null>(null);
  const [drawing,setDrawing]=useState<ArrowKind|null>(null);
  const [drag,setDrag]=useState<{id:string;level:number}|null>(null);
  const [multi,setMulti]=useState<string[] | null>(null);
  const pivot=useRef("");
  const [origin,setOrigin]=useState<{id:string;pin:Anchor}|null>(null);
  const [characters,setCharacters]=useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<keyof typeof t | null>(null);
  const [pending, setPending] = useState<"back" | "new" | Sample | PhraseProject | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const firstTool = useRef<HTMLButtonElement>(null);
  const reading=calm&&!logic;
  const dirty = !!session && session.project !== saved;
  const [layer,setLayer]=useState<"projects"|"report"|"proof"|null>(null);
  const zh=prefs.language==="zh";
  const draft=useDrafts(session?.project,logic,dirty);
  const opening=useRef<{doc:PhraseProject;record:Draft}|null>(null);
  const stored=draft.status==="stored"||draft.status==="fork";
  const localText=zh?{
    idle:"自动保存已开启",writing:"正在保存草稿…",stored:"已保存到本机",fork:"已另存为冲突副本",error:"本机保存失败，请下载副本"
  }:{
    idle:"Autosave on",writing:"Saving draft…",stored:"Saved locally",fork:"Conflict saved separately",error:"Local save failed. Download a copy."
  };
  const preset = presets[prefs.density];
  const lang = session ? session.project.sources[0].id as Language : "zh";
  const fontSize = lang === "he" || lang === "el" ? prefs.font * preset[lang] / preset.font : prefs.font;
  const style = { fontSize, lineHeight: prefs.spacing + (lang === "he" ? .2 : .05) };
  const analysis = session?.project.analyses[0];
  const units = analysis?.units ?? [];
  const { depths, parents } = analysis ? ancestry(analysis) : { depths: new Map<string, number>(), parents: new Map<string, string>() };
  const idx = units.findIndex(u => u.id === session?.selected);
  const numbered = new Map(units.map((u, i) => [u.id, i + 1]));
  const selected = session?.selected ?? "";

  const folded=new Set(units.filter(u=>u.decoration?.hidden).map(u=>u.id));
  const currentGroup=units[idx]?.decoration?.group;
  const hidden=folded.has(selected);
  const collapsed=zh?"已隐藏":"Hidden";
  const refs=analysis ? connections(analysis).filter(r=>!folded.has(r.from.id)&&!folded.has(r.to.id)) : [];
  const sweep=useCrossPen(session?.project,pen,(start,end)=>{
    if(pen)act({type:"stroke",start,end,pen},start.id);
  });
  const free=useFreeLink(!pen&&!logic&&!reading&&!multi&&!drawing&&!busy&&!pending&&!layer?analysis:undefined,(a,b)=>{
    act({type:"reference",edge:{from:a.pin,to:b.pin}},a.id);
  });
  function selectGroup(group:number){
    if(!session||drawing)return;
    const ids=members(units,group);
    dismiss();pivot.current=ids[0];setMulti(ids);setNotice(null);
    setSession({...session,selected:ids[0]});
  }
  useEffect(()=>{
    if(lines==="references"&&!refs.length)filterLines(previousLines.current);
  },[lines,refs.length]);
  const positions=new Map(units.map(u=>[u.id,u.indent??depths.get(u.id)!]));
  const extra=useMemo(()=>{
    if(!analysis)return 0;
    const ids=analysis.units.map(u=>u.id);
    const {depths}=ancestry(analysis);
    const starts=new Map(analysis.units.map(u=>[u.id,u.indent??depths.get(u.id)??0]));
    return marginForArrows(ids,starts,analysis.links);
  },[analysis]);
  const hasLayout=units.some(u=>!!u.decoration);
  function groupFor(id:string){
    if(multi)return multi.includes(id)?multi:[id];
    const group=units[(numbered.get(id)??0)-1]?.decoration?.group;
    return group?members(units,group):[id];
  }
  const group=groupFor(selected);
  const stops=group.map(id=>positions.get(id)!);
  const moving=drag?groupFor(drag.id):[];
  const shift=drag?moveDelta(moving.map(id=>positions.get(id)!),drag.level-positions.get(drag.id)!):0;
  function wordAt(point:Anchor & {id:string}){
    return excerpt(sliceUnit(session!.project,units[numbered.get(point.id)!-1]).slice(point.start,point.end));
  }
  function pick(id:string,range:boolean){
    if(!session || drawing)return;
    const anchor=range && multi ? pivot.current : selected;
    const n=numbered.get(anchor)!, m=numbered.get(id)!;
    const existing=multi??[selected];
    const ids=range ? units.slice(Math.min(n,m)-1,Math.max(n,m)).map(u=>u.id) :
      existing.includes(id) && existing.length>1 ? existing.filter(u=>u!==id) :
      Array.from(new Set([...existing,id]));
    pivot.current=range ? anchor : (ids.includes(id)?id:ids[ids.length-1]);
    setMulti(ids);
    setSession({...session,selected:ids.includes(id)?id:ids[ids.length-1]});
    setNotice(null);
  }
  function move(id:string,delta:number) {
    act({type:"move",ids:groupFor(id),delta},id);
  }
  function cancelMode(){
    ink(undefined);
    setMulti(null);setRepin(undefined);setDrawing(null);setOrigin(null);setNotice(null);
    focusUnit(selected);
  }
  useEffect(() => {
    if (!dirty||stored) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = true; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty,stored]);
  useEffect(() => {
    if (pending) dialog.current?.showModal();
    else dialog.current?.close();
  }, [pending]);

  const row = (id: string) => area.current?.querySelector<HTMLTextAreaElement>('textarea[data-unit="' + id + '"]');
  useLayoutEffect(() => {
    const host = area.current;
    if (!host) return;
    let active = true;
    const measure = () => {
      if (!active) return;
      const rows = Array.from(host.querySelectorAll<HTMLElement>("[data-unit]"));
      for (const r of rows) {
        r.style.height = "auto";
        r.parentElement!.removeAttribute("data-wrapped-pin");
      }
      const pins = new Set(analysis?.links.filter(l=>l.anchor).map(l=>l.parentId));
      for(const ref of connections(analysis!)){pins.add(ref.from.id);pins.add(ref.to.id);}
      const targets = rows.filter(r=>pins.has(r.dataset.unit ?? "") &&
        r.scrollHeight > parseFloat(getComputedStyle(r).lineHeight)*1.6 + 6);
      // On an interior line the word arrow needs its own gap between glyphs.
      for(const r of targets)r.parentElement!.setAttribute("data-wrapped-pin","true");
      if(reading)return;
      const heights = rows.map(r => r.scrollHeight);
      rows.forEach((r, i) => { r.style.height = heights[i] + 2 + "px"; });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    document.fonts.ready.then(measure);
    return () => { active = false; observer.disconnect(); };
  }, [analysis, fontSize, prefs.spacing, prefs.density, prefs.indentWidth, drag, drawing,logic,lines,details,reading,panel,narrow,pen]);

  function mark(op:MarkOp,field?:string){
    if (!session || busy || pending || drawing) return;
    try {
      const next=edit(session,op);
      if (next===session)return;
      if (field && typing.current?.field===field && typing.current.project===session.project)
        next.past=session.past;
      typing.current=field?{field,project:next.project}:null;
      setSession(next);setNotice(null);
    } catch (err) { feedback(err); }
  }
  function inspect(id:string,edge:number|"parent"="parent",section=edge==="parent"?".relation":".stroke-set"){
    if(!session || busy || pending || drawing || multi)return;
    setPen(undefined);concentrate(false);setSession({...session,selected:id});setChosen(edge);setPanel(true);setNotice(null);
    requestAnimationFrame(()=>{
      const root=area.current?.closest(".analysis-desk");

      const group=root?.querySelector(".mark-panel "+section);
      group?.scrollIntoView({block:"nearest"});
      if(section===".memo-set")group?.querySelector("textarea")?.focus();
      else if(section!==".stroke-set")group?.querySelector<HTMLInputElement>("input")?.select();
    });
  }
  function feedback(err: unknown) {
    const code = err instanceof ProjectError ? err.code : err;
    switch (code) {
      case "size": case "version": case "encoding": case "unsupported": case "path":
      case "range": case "arity": case "grouped": case "conflict": case "overlap": case "duplicate": setNotice(code); break;
      case "pin": setNotice("detachPin"); break;
      case "tree": case "boundary": case "limit": case "linked": case "segmenter": case "reference":
        setNotice(code); break;
      case "format": setNotice("invalid"); break;
      default: setNotice("failed");
    }
  }
  function focusUnit(id: string, caret = 0, end = caret) {
    requestAnimationFrame(() => {
      const field = row(id);
      if(!field){
        area.current?.querySelector<HTMLButtonElement>('.restore-line[data-unit="'+id+'"]')?.focus({preventScroll:true});
        return;
      }
      field.focus({ preventScroll: true });
      field?.setSelectionRange(caret, end);
      field?.scrollIntoView({ block: "nearest" });
    });
  }
  function switchReading(){
    setPen(undefined);
    ink(undefined);
    concentrate(!calm);
    if(!logic)requestAnimationFrame(()=>{
      const active=area.current?.querySelector<HTMLElement>('[data-unit="'+selected+'"]');
      active?.focus({preventScroll:true});
      active?.scrollIntoView({block:"nearest",inline:"nearest"});
    });
  }
  function replace(next: NonNullable<typeof pending>) {
    setPen(undefined);ink(undefined);dismiss();editHeading(undefined);find(false);concentrate(false);displayLines("individual");logicRow.current=undefined;
    const restore=opening.current?.doc===next?opening.current:null;
    opening.current=null;
    draft.attach(restore?.record,restore?.doc);
    setPending(null);setChosen("parent");typing.current=null;
    setRepin(undefined);setDrawing(null);setDrag(null);setMulti(null);setOrigin(null);
    setLogic(restore?restore.record.current.logic:typeof next==="object" && !!next.analyses[1]);
    bump(n=>n+1);
    if (next === "back") { leave(); return; }
    setNotice(null);
    setDownloaded(null);
    if (next === "new") {
      setSaved(null); setSession(null);
    } else if (isPhrase(next)) {
      const e = startEditor(next);
      setSession(e); setSaved(next); setNotice("opened"); focusUnit(e.selected);
    } else leave(next);
  }
  function request(next: NonNullable<typeof pending>) {
    if (dirty) {void draft.flush();setPending(next);}
    else replace(next);
  }
  function resume(d:Draft){
    const doc=readVersion(d.current);
    opening.current={doc,record:d};
    setLayer(null);
    request(doc);
  }
  async function file(action: "save" | "open") {
    if (busy || pending) return;
    typing.current=null;
    setBusy(true);
    try {
      if (action === "open") {
        const loaded = await openProject();
        if (loaded) request(loaded);
        else setNotice("cancelled");
      } else if (session) {
        const result = await saveProject(session.project);
        if (result === "saved") setSaved(session.project);
        if (result === "exported") setDownloaded(session.project);
        setNotice(result);
      }
    } catch (err) { feedback(err); }
    finally { setBusy(false); }
  }
  async function showExample(withLogic:boolean|"parallel"=false) {
    setBusy(true);
    try {
      const demo=await (withLogic==="parallel"?parallelExample:withLogic?logicExample:example)(prefs.language,crypto.randomUUID());
      setLogic(!!withLogic);
      setSaved(demo.project); setNotice(withLogic?"logicNote":"exampleNote"); setSession(demo);
    } catch (err) { feedback(err); }
    finally { setBusy(false); }
  }
  function begin(title:string, source:Source) {
    try {
      const p = fromVerses(title,source,crypto.randomUUID());
      setSession(startEditor(p)); setNotice(null); focusUnit("u1");
    } catch (err) { feedback(err); }
  }
  function shiftMode(next:boolean){
    if(!session||next===logic)return;
    const a=logicOf(session.project);
    if(next)logicRow.current=Math.max(0,correspondingRow(units[idx],a.units));
    else{
      const from=a.units[logicRow.current??0]??a.units[0];
      const i=correspondingRow(from,units);
      if(i>=0){
        setSession({...session,selected:units[i].id});
        requestAnimationFrame(()=>row(units[i].id)?.scrollIntoView({block:"center",inline:"nearest"}));
      }
    }
    mode(next);
  }
  function mode(next:boolean){
    setPen(undefined);ink(undefined);dismiss();
    concentrate(false);
    setLogic(next);setRepin(undefined);setDrawing(null);setMulti(null);setOrigin(null);setDrag(null);
    typing.current=null;setNotice(null);
  }
  function applyLogic(op:Command,field?:string){
    if(!session || busy || pending)return null;
    try {
      const {editor,focus}=logicalEdit(session,op);
      if(editor!==session){
        if(field && typing.current?.field===field && typing.current.project===session.project)editor.past=session.past;
        typing.current=field?{field,project:editor.project}:null;
        setSession(editor);
      }
      setNotice(null);
      return {focus};
    }catch(err){feedback(err);return null;}
  }
  async function addColumn(lang:Language){
    if(!session||busy||pending)return;
    setBusy(true);
    try{
      const source=await parallelSource(session.project.sources[0],lang);
      applyLogic({type:"addColumn",source});
    }catch{setNotice("reference");}
    finally{setBusy(false);}
  }
  function startDrawing(id:string) {
    if (!session || busy || pending || session.project.analyses[0].units.length<2)return;
    if(drawing && drawing!=="relative" && selected===id){cancelMode();return;}
    setSession({...session,selected:id});
    setNotice(null);
    setOrigin(null);setMulti(null);
    concentrate(false);setDrawing(session.project.analyses[0].links.find(l=>l.childId===id)?.arrow==="word"?"word":"phrase");
  }
  function startReference(){
    setRepin(undefined);
    if (!session) return;
    if (drawing==="relative") {cancelMode();return;}
    const field=row(selected);
    const tabs=units[idx].decoration?.tabs;
    const text=sliceUnit(session.project,units[idx]);
    const view=visualText(text,tabs);
    const pin=field && field.selectionStart!==field.selectionEnd ?
      logicalPin(tabs,{ start:sourceOffset(view,field.selectionStart), end:sourceOffset(view,field.selectionEnd) }) : null;
    setOrigin(pin && text.slice(pin.start,pin.end).trim()?{id:selected,pin}:null);
    setMulti(null);setNotice(null);setDrawing("relative");
  }
  function target(id:string,anchor?:Anchor) {
    if(drawing==="relative" && anchor && session){
      if(repin){
        try{
          const pin=toSource(units[numbered.get(id)!-1],anchor,lang==="zh"?0:1);
          act({type:"redirect",...repin,pin},id);
        }catch(error){feedback(error);}
        return;
      }
      if(!origin) {
        setOrigin({id,pin:anchor});
        setSession({...session,selected:id});
        return;
      }
      try{
        const gap=lang==="zh"?0:1;
        const from=toSource(units[numbered.get(origin.id)!-1],origin.pin,gap);
        const to=toSource(units[numbered.get(id)!-1],anchor,gap);
        act({type:"reference",edge:{from,to}},origin.id);
      }catch(err){feedback(err);}
      return;
    }
    if (!drawing || id===selected)return;
    act({type:"connect",arrow:drawing,parent:id,anchor});
  }
  function act(op: Edit | "split" | "undo" | "redo", id=selected) {
    if(reading&&!(typeof op==="object"&&op.type==="visibility"&&!op.hide))return;
    if (!session || busy || pending) return;
    dismiss();typing.current=null;setChosen("parent");
    setRepin(undefined);setDrawing(null);setOrigin(null);
    const movingGroup=typeof op==="object" && op.type==="move" && multi?.includes(id);
    if(!movingGroup)setMulti(null);
    try {
      let caret = 0;
      if (op === "split") {
        const target = row(selected);
        if (!target || target.selectionStart !== target.selectionEnd) { setNotice("selected"); return; }
        const original = sliceUnit(session.project, units[idx]);
        const tabs=units[idx].decoration?.tabs;
        op={type:"split",offset:logicalOffset(tabs,sourceOffset(visualText(original,tabs),target.selectionStart))};
      } else if (typeof op === "object" && op.type === "merge") caret = row(id)?.value.length ?? 0;
      if(typeof op==="object"&&op.type==="merge"){
        const below=units[units.findIndex(u=>u.id===id)+1]?.decoration;
        const here=units[units.findIndex(u=>u.id===id)]?.decoration;
        if(below?.group!==here?.group||below?.hidden||here?.hidden||below?.tint&&here?.tint&&below.tint!==here.tint){
          setNotice("formatConflict");return;
        }
        if(below?.gap||below?.heading){setNotice("removeHeading");return;}
      }
      const useBrush=brush&&typeof op==="object"&&(op.type==="reference"||drawing&&op.type==="connect"&&op.parent!==null);
      const next = typeof op === "string" ? travel(session, op) : edit({...session,selected:id}, op,useBrush?brush:undefined);
      if(useBrush)ink(undefined);
      if(typeof op==="object"&&(op.type==="reference"||op.type==="redirect"||op.type==="reverse")&&lines!=="all")displayLines("all");
      if(lines==="references" && typeof op==="object" && (op.type==="connect"||op.type==="attach"))displayLines("individual");
      setSession(next); setNotice(null);
      if(typeof op==="string" && next!==session){
        const nextLogic=next.project.analyses[1]!==session.project.analyses[1];
        if(nextLogic!==logic)mode(nextLogic);
        if(nextLogic)return;
      }
      if(reading)return;
      if(typeof op==="object"&&op.type==="stroke"){
        requestAnimationFrame(()=>row(next.selected)?.focus({preventScroll:true}));
        return;
      }
      if(typeof op==="object"&&op.type==="decorate"&&op.action.tool==="pen")return;
      if(!movingGroup && !(typeof op==="object" && op.type==="move" && document.activeElement?.classList.contains("grip")))
        focusUnit(next.selected, caret);
    } catch (err) { feedback(err); row(selected)?.focus(); }
  }
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if(e.isComposing || document.querySelector("dialog[open]"))return;
      if (e.defaultPrevented||layer)return;
      if(pen&&!finding&&!pending&&e.key==="Escape"){e.preventDefault();finishPen();return;}
      if(e.key==="F7"&&!finding&&!(e.target instanceof HTMLElement&&e.target.closest(".mark-panel"))&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&session&&!logic&&!reading&&!busy&&!layer&&!pending&&!multi&&!drag&&!drawing&&!popup&&!hidden){
        e.preventDefault();if(!e.repeat){if(pen)finishPen();else startPen();}return;
      }
      if(brush&&e.key==="Escape"&&!drawing&&!multi&&!finding){e.preventDefault();ink(undefined);return;}
      if(!pending&&!busy&&session&&!drawing&&!multi&&!drag){
        if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="g"){
          e.preventDefault();find(true);
          requestAnimationFrame(()=>{document.querySelector<HTMLInputElement>(".sf-find input")?.select();});
          return;
        }
        const canvas=e.target===document.body||e.target instanceof HTMLElement&&e.target.matches(".phrase-view,.read-line");
        if(e.key==="F8"||(!logic&&canvas&&e.key===" "&&!e.repeat&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.shiftKey)){
          e.preventDefault();if(!e.repeat)switchReading();return;
        }
        if(e.key==="Escape"&&(finding||calm)){
          e.preventDefault();if(finding)find(false);else concentrate(false);return;
        }
      }
      if(!pending&&!busy&&session&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="p"){
        e.preventDefault();setLayer(reading?"proof":"report");return;
      }
      if (!logic && panel && !pen && session && narrow && !pending) {
        if(!e.isComposing && (e.ctrlKey || e.metaKey) && ["s","o"].includes(e.key.toLowerCase())) {
          e.preventDefault();
          if(e.key.toLowerCase()==="s")void file("save");
        }
        return;
      }
      if(logic && e.target instanceof HTMLElement && e.target.closest(".logic-summary,.group-note") &&
        (e.ctrlKey||e.metaKey) && ["z","y"].includes(e.key.toLowerCase()))return;
      if(e.target instanceof HTMLElement && e.target.closest(".mark-panel")){
        if(e.key==="Escape" && !e.isComposing){setPanel(false);focusUnit(selected);return;}
        if((e.ctrlKey||e.metaKey) && ["y","z"].includes(e.key.toLowerCase()) &&
          (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement))return;
      }
      if ((drawing || multi) && !pending && !drag && !e.isComposing && e.key==="Escape") {
        e.preventDefault();cancelMode();return;
      }
      if (e.isComposing || pending || busy || e.altKey || !(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === "s" && session) void file("save");
      else if (key === "o") void file("open");
      else if (session && (key === "z" || key === "y")) act(key === "y" || e.shiftKey ? "redo" : "undo");
      else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  });
  const source = session?.project.sources[0];
  const linkedTo = parents.get(selected);
  const choices:LineChoice[]=[];
  const parentLink=analysis?.links.find(l=>l.childId===selected&&!folded.has(l.parentId));
  if(parentLink)choices.push({target:"parent",title:m.parent+"  ·  "+(idx+1)+" → "+numbered.get(parentLink.parentId)+
    (parentLink.anchor?" · "+wordAt({id:parentLink.parentId,...parentLink.anchor}):""),
    kind:parentLink.arrow??"phrase",style:parentLink.style});
  for(const r of refs){
    if(r.from.id!==selected && r.to.id!==selected)continue;
    const edge=analysis!.references![r.index];
    choices.push({target:r.index,kind:"relative",style:edge.style,caption:edge.caption,
      title:m.ref+" "+(r.index+1)+"  ·  "+wordAt(r.from)+" → "+wordAt(r.to)});
  }
  function openRow(id:string,box:DOMRect,keyboard:boolean){
    if(!session||drawing||multi||pending||busy)return;
    setChosen("parent");setSession({...session,selected:id});setNotice(null);
    pop({kind:"row",id,x:box.left+box.width/2,top:box.top,bottom:box.bottom,keyboard});
  }
  function openLine(child:string,x:number,y:number,index?:number){
    const id=index===undefined?child:refs.find(r=>r.index===index)?.from.id;
    if(!session||!id||!numbered.has(id))return;
    setSession({...session,selected:id});setChosen(index??"parent");setNotice(null);
    pop({kind:"line",id,x,top:y,bottom:y,target:index??"parent"});
  }
  function dismiss(restore=false){
    pop(undefined);
    if(!restore||!popup)return;
    const field=row(popup.id);
    if(popup.kind==="row")field?.parentElement?.querySelector<HTMLButtonElement>(".grip")?.focus({preventScroll:true});
    else field?.focus({preventScroll:true});
  }
  const menuTarget=popup?.kind==="line"?
    popup.target==="parent"?linkedTo:refs.find(r=>r.index===popup.target)?.to.id:undefined;
  const tabStop=units[idx]?.indent ?? depths.get(selected) ?? 0;
  const children = units.filter(u => parents.get(u.id) === selected);
  const chain = [selected];
  while (parents.has(chain[0])) chain.unshift(parents.get(chain[0])!);
  const partRows = new Map<number, string[]>();
  for (const unit of units) for (const span of unit.spans) {
    const parts = partRows.get(span.verseIndex) ?? [];
    parts.push(unit.id);
    partRows.set(span.verseIndex,parts);
  }
  const firstOfSet=group.length?Math.min(...group.map(id=>numbered.get(id)!))-1:idx;
  const prior=units.slice(0,Math.max(0,firstOfSet)).reverse().find(u=>!u.decoration?.hidden);
  const alignTo=prior?positions.get(prior.id)!+tabStop-positions.get(units[firstOfSet].id)!:undefined;
  const arrowIndex=popup?.kind==="line"&&typeof popup.target==="number"?popup.target:undefined;
  const warning = notice && !["gripHint","saved", "opened", "exported", "cancelled", "exampleNote","logicNote"].includes(notice);
  return <div className="app phrasing" data-pen={pen} data-layer={layer??undefined} data-calm={calm} data-map={!logic&&!!session&&(!details||reading)} data-active-mode={logic?"logic":"phrase"} data-theme={prefs.theme} data-density={prefs.density}>
    <header>
      <strong><Icon name="book" />ScriptureFlow <span>经流</span><small className="version-tag">M5.13</small></strong>
      <button aria-label={t.back} disabled={busy} onClick={() => request("back")}>
        <span className="phrase-full">{t.back}</span><span className="phrase-short">{t.shortBack}</span></button>
      <div className="spacer" />
      {session && <div className="logic-switch module-switch" role="group" aria-label={t.heading+" / "+t.logic}>
        <button disabled={busy} aria-pressed={!logic} onClick={()=>shiftMode(false)}>{t.heading}</button>
        <button disabled={busy} aria-pressed={logic} onClick={()=>shiftMode(true)}>{t.logic}</button>
      </div>}
      {session&&<section className="reading-tools">
        <button className="locate-toggle" title="Ctrl + G" aria-pressed={finding} disabled={busy||!!drawing||!!multi}
          onClick={()=>find(!finding)}>
          <svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8">
            <circle cx="8.5" cy="8.5" r="5.8"/><path d="M13 13l5 5"/></svg>{zh?"定位":"Find"}</button>
        {reading&&<button className="proof-open" title="Ctrl + P" onClick={()=>setLayer("proof")}>
          {zh?"按版面打印":"Print layout"}</button>}
        <button className="calm-toggle" title={logic?"F8":zh?"在经文上按空格或 F8 切换阅读":"Space in a phrase or F8 to toggle reading"} aria-pressed={calm} disabled={busy||!!drawing||!!multi}
          onClick={switchReading}>
          <svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7">
            <path d="M3 8V3h5 M12 3h5v5 M17 12v5h-5 M8 17H3v-5"/></svg>
          {logic?(zh?(calm?"退出专注":"专注"):(calm?"Exit focus":"Focus")):
            (zh?(calm?"返回编辑":"阅读"):(calm?"Edit":"Read"))}</button>
      </section>}
      <button className="my-projects" disabled={busy} onClick={()=>setLayer("projects")}>
        {zh?"本机项目":"Projects"}{draft.records.length?" · "+draft.records.length:""}</button>
      {session&&<button className="open-report" disabled={busy} onClick={()=>setLayer("report")}>{zh?"导出":"Export"}</button>}
      {session && <button disabled={busy} onClick={() => request("new")} title={t.newPassage} aria-label={t.newPassage}>
        <span className="phrase-full">{t.newPassage}</span><span className="phrase-short">{t.shortNew}</span></button>}
      <button disabled={busy} onClick={() => void file("open")}><Icon name="open" />{t.open}</button>
      {session && <button disabled={busy} className="primary" onClick={() => void file("save")}>
        <Icon name="save" />{isTauri() ? t.save : t.download}</button>}
    </header>
    {!session ? <PassagePicker ui={prefs.language} busy={busy} begin={begin} demo={()=>void showExample()} logicDemo={()=>void showExample(true)} parallelDemo={()=>void showExample("parallel")} /> :
      logic ? <LogicWorkbench key={revision} finding={finding} stopFind={()=>find(false)}
        startIndex={logicRow.current} remember={i=>{logicRow.current=i;}} exitCalm={()=>concentrate(false)} editor={session} prefs={prefs} change={change} fontSize={fontSize}
        busy={busy||!!pending} addColumn={addColumn} apply={applyLogic} travel={act} stopTyping={()=>{typing.current=null;}}/> : <>
      {finding&&<Locator initialQuery={query} key={query} project={session.project} units={units} names={rowNames(session.project,analysis!)}
        zh={zh} disabled={busy||!!multi||!!drawing} close={()=>find(false)}
        select={i=>{setSession({...session,selected:units[i].id});setChosen("parent");setNotice(null);}}/>}
      <div className="phrase-tools" role="group" aria-label={t.tools}>
        {pen?<PenBar value={pen} zh={zh} finish={finishPen} change={v=>{lastPen.current=v;setPen(v);}}/>:<>
        <button ref={firstTool} onClick={() => act("split")} disabled={hidden||busy || !!multi || !!drawing}>{t.split}</button>
        <button onClick={() => act({type:"merge"})} disabled={hidden||busy || !!multi || !!drawing || idx === units.length - 1}>{t.merge}</button>
        <button title={t.indentOnly} onClick={()=>move(selected,1)} disabled={hidden||busy || !!drawing || Math.max(...stops)>=32}>{t.indent}</button>
        <button title={t.indentOnly} onClick={()=>move(selected,-1)} disabled={hidden||busy || !!drawing || Math.min(...stops)===0}>{t.outdent}</button>
        <button className="multi-action" aria-pressed={!!multi} disabled={hidden||busy||!!drawing} onClick={()=>{
          if(multi)cancelMode();
          else {pivot.current=selected;setMulti([selected]);}
        }}>{t.multi}</button>
        <button className="draw-action" aria-pressed={!!drawing && drawing!=="relative"} disabled={hidden||busy||!!multi||units.length<2}
          onClick={()=>startDrawing(selected)}><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <path d="M15 14H9Q4 14 4 9V3M1 6l3-3 3 3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>{t.draw}</button>
        <button className="reference-action" title={zh?"点击两词连线，或按住 Alt 从一词拖向另一词":"Choose two words or Alt-drag between them"} aria-pressed={drawing==="relative"} disabled={hidden||busy||!!multi}
          onClick={startReference}><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
          <path d="M3 14C3 8 15 10 15 3M11 6l4-3 2 4" stroke="currentColor" fill="none" strokeWidth="1.8" strokeLinecap="round"/></svg>{t.refs}</button>
        {linkedTo && !multi && !drawing && <button className="erase" onClick={()=>act({type:"connect",parent:null,arrow:"phrase"})}>{t.removeArrow}</button>}
        <button className="pen-toggle" title={zh?"连续高亮、下划线、橡皮擦 (F7)":"Highlight, underline or erase (F7)"}
          aria-keyshortcuts="F7" disabled={hidden||busy||!!drawing||!!multi} onClick={startPen}>
          <PenGlyph/>{zh?"标记笔":"Pen"}</button>
        <button className="mark-toggle" aria-pressed={panel} disabled={hidden||busy||!!drawing}
          onClick={()=>{setPanel(!panel);setNotice(null);}}>
          <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
            <rect x="2" y="3" width="16" height="14" rx="2"/><path d="M11 3v14M14 7h1M14 10h1"/>
          </svg>{m.show}</button></>}
        <button className="map-history" aria-label={t.undo} title={t.undo} onClick={() => act("undo")} disabled={busy || !session.past.length}>
          <svg aria-hidden="true" width="17" height="17" viewBox="0 0 20 20"><path d="M8 3 3 8l5 5M3 8h9a5 5 0 0 1 0 10h-2"/></svg><span>{t.undo}</span></button>
        <button className="map-history" aria-label={t.redo} title={t.redo} onClick={() => act("redo")} disabled={busy || !session.future.length}>
          <svg aria-hidden="true" width="17" height="17" viewBox="0 0 20 20"><path d="m12 3 5 5-5 5m5-5H8a5 5 0 0 0 0 10h2"/></svg><span>{t.redo}</span></button>
        <div className="spacer" />
        {!pen&&<label>{t.parent}<select disabled={hidden||busy||!!multi||!!drawing} value={parents.get(selected) ?? ""}
          onChange={e => act({type:"attach",parent:e.target.value || null})}>
          <option value="">{t.none}</option>
          {units.map((u, i) => u.id !== selected && (!u.decoration?.hidden||parents.get(selected)===u.id) && <option value={u.id} key={u.id}>{t.row} {i + 1} · {folded.has(u.id)?collapsed:excerpt(sliceUnit(session.project,u))}</option>)}
        </select></label>}
      </div>
      {units.length>=12&&<PassageProgress zh={zh} logic={false} title={session.project.title} names={rowNames(session.project,analysis!)}/>}
      <div className="analysis-desk">
      <main className="phrase-view">
        <div className="phrase-title"><h1><bdi>{session.project.title}</bdi></h1>
          <span>{source?.credit ? editionName(lang) : t[lang]} · {t.heading}</span>
          {source?.credit && <details className="source-credit"><summary>{t.credit}</summary><p>{source.credit}</p></details>}
          <div className="spacer" />
          {folded.size>0&&<button className="restore-all" disabled={!!drawing||!!multi||busy}
            onClick={()=>act({type:"visibility",hide:false,ids:Array.from(folded)})}>
            {zh?"全部显示":"Show all"} · {folded.size}</button>}
          {!reading&&<button className="detail-toggle" aria-pressed={details} title={zh?"操作提示、依附路径和完整标注":"Editing help, dependency path and full labels"}
            onClick={()=>expand(!details)}>
            <svg viewBox="0 0 18 18" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M2 4h2m2 0h10M2 9h2m2 0h10M2 14h2m2 0h10"/></svg>{zh?"详情":"Details"}</button>}
          <label className="indent-setting">
            {zh?"缩进":"Indent"}
            <select aria-label={zh?"每级缩进宽度":"Indent width"} value={prefs.indentWidth}
              onChange={e=>change({indentWidth:Number(e.currentTarget.value)})}>
              <option value={0}>{zh?"自动":"Auto"}</option>
              {Array.from({length:31},(_,i)=>24+i*2).map(w=><option key={w} value={w}>{w} px</option>)}
            </select>
          </label>
          <select className="show-lines" aria-label={zh?"箭头显示":"Arrow display"} value={lines}
            onChange={e=>displayLines(e.target.value)}>
            <option value="individual">{zh?"独立箭头":"Individual arrows"}</option>
            <option value="tree">{zh?"层级箭头":"Branch view"}</option>
            <option value="all">{zh?"全部箭头":"All arrows"}</option>
            <option value="linked">{zh?"仅看关联":"Related only"}</option>
            <option value="references" disabled={!refs.length}>{zh?"只看指代":"References only"}</option>
            <option value="none">{zh?"隐藏箭头":"Hide arrows"}</option>
          </select>
          <div className="phrase-zoom">
          <button aria-label={t.smaller} title={t.smaller} disabled={prefs.font <= 14} onClick={() => change({font:prefs.font - 1})}>−</button>
          <output>{prefs.font} px</output>
          <button aria-label={t.larger} title={t.larger} disabled={prefs.font >= 30} onClick={() => change({font:prefs.font + 1})}>+</button>
          </div>
        </div>
        <p className="phrase-tip" id="phrase-tip"><span className="phrase-full">{t.tip}</span><span className="phrase-short">{t.touchTip}</span></p>
        {multi ? <div className="path-strip batch" role="group" aria-label={t.multi}>
          <b role="status">{t.count} {multi.length}</b>
          <button className="make-bundle" disabled={!canBundle(units,multi)} title={zh?"连续选择至少两个未分组短语":"Select consecutive ungrouped lines"}
            onClick={()=>act({type:"bundle",ids:multi})}>{zh?"组成一组":"Group"}</button>
          {currentGroup&&<button className="break-bundle" onClick={()=>act({type:"unbundle",group:currentGroup})}>{zh?"取消分组":"Ungroup"}</button>}
          <button className="hide-picked" onClick={()=>act({type:"visibility",ids:multi,hide:true})}>{zh?"隐藏所选":"Hide selected"}</button>
          <TintPicker zh={zh} choose={tone=>act({type:"tint",ids:multi,tone})}/>
          <button onClick={cancelMode}>{t.finish}</button>
        </div> : drawing?<div className="path-strip drawing" role="group" aria-label={t.relation}>
          {drawing==="relative" ? <>
            <b>{repin?(repin.side==="from"?(zh?"点选新起点":"Choose new start"):(zh?"点选新终点":"Choose new end")):t.refs}</b>
            {lang==="zh" && <button className="segment-toggle" aria-pressed={characters} onClick={()=>setCharacters(!characters)}>
              {characters?t.byWord:t.characters}</button>}
            {origin && <button onClick={()=>setOrigin(null)} title={t.again}><bdi>{wordAt({...origin.pin,id:origin.id})}</bdi> ×</button>}
            <span role="status">{repin?"":origin?t.pickTo:t.pickFrom}</span>
          </>:<>
            <b>{t.drawFrom} {idx+1}</b>
            {(["phrase","word","relative"] as const).map(a=><button key={a} aria-pressed={drawing===a}
              data-kind={a} onClick={()=>{setDrawing(a);setOrigin(null);}}><i/>{a==="relative"?t.refs:t[a]}</button>)}
            <span role="status">{drawing==="phrase"?(zh?"点圆点或整行，依附到短语":"Choose a dot or row for a phrase"):(zh?"点一个词，或点圆点依附整句":"Choose a word, or a dot for the whole phrase")}</span>
          </>}
          <button className="cancel-draw" onClick={cancelMode}>{t.stop}</button>
        </div>:<div className="path-strip trail" aria-live="polite">
          <b>{t.pathTitle}</b>
          {chain.map((id,i)=>{
            const n=numbered.get(id)!;
            const text=folded.has(id)?collapsed:excerpt(sliceUnit(session.project,units[n-1]));
            return <button key={id} aria-current={id===selected} onClick={()=>focusUnit(id)}
              title={text} aria-label={t.row+" "+n+" · "+text}>
              {i>0 && <span aria-hidden="true">›</span>}<strong>#{n}</strong>
              <bdi lang={lang}>{text}</bdi>
            </button>;
          })}
          <span>{t.tabs} {tabStop} · {t.level} {depths.get(selected)} · {t.children} {children.length}</span>
        </div>}
        {refs.length>0 && <div className="word-links" role="group" aria-label={t.linkedWords}>
          <button className="refs-only" aria-pressed={lines==="references"} disabled={!!drawing}
            onClick={()=>displayLines(lines==="references"?previousLines.current:"references")}>
            {lines==="references"?(zh?"返回原视图":"Previous view"):(zh?"只看指代":"References only")} · {refs.length}
          </button>
          {refs.map(r=><div key={r.index} data-highlight={r.from.id===selected||r.to.id===selected}>
            <button title={t.origin} disabled={!!drawing||!!multi} onClick={()=>focusUnit(r.from.id)}>{numbered.get(r.from.id)} <bdi>{wordAt(r.from)}</bdi></button>
            <span>→</span>
            <button title={t.endPoint} disabled={!!drawing||!!multi} onClick={()=>focusUnit(r.to.id)}>{numbered.get(r.to.id)} <bdi>{wordAt(r.to)}</bdi></button>
            <button className="edit-ref" title={m.styleRef} aria-label={m.styleRef+" "+(r.index+1)} disabled={!!drawing||!!multi}
              onClick={()=>inspect(r.from.id,r.index)}>
              {analysis!.references![r.index].caption && <bdi>{analysis!.references![r.index].caption}</bdi>}
              <svg width="15" height="15" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <path d="M3 15l.6-3.8 9-9L16 5.5l-9 9zM11 4l3 3"/>
              </svg>
            </button>
            <button className="remove-ref" disabled={!!drawing||!!multi} aria-label={t.removeRef+" "+(r.index+1)} title={t.removeRef}
              onClick={()=>act({type:"removeReference",index:r.index})}>×</button>
          </div>)}
        </div>}
        <div className="phrases" data-grouped={units.some(u=>!!u.decoration?.group)} data-paper={reading} onCopy={e=>{
            if(!reading||!hasLayout)return;
            const selection=window.getSelection();
            if(!selection?.rangeCount||selection.isCollapsed)return;
            const range=selection.getRangeAt(0);
            const text:string[]=[];
            let padded=false;
            for(const ink of e.currentTarget.querySelectorAll<HTMLElement>(".read-ink")){
              const node=ink.firstChild;
              if(!node||!range.intersectsNode(node))continue;
              const id=ink.closest<HTMLElement>("[data-unit]")!.dataset.unit!;
              const unit=units[numbered.get(id)!-1],tabs=unit.decoration?.tabs;
              padded ||= !!tabs?.length;
              const lo=range.startContainer===node?range.startOffset:0;
              const hi=range.endContainer===node?range.endOffset:node.textContent!.length;
              const start=logicalOffset(tabs,lo),end=logicalOffset(tabs,hi);
              if(end>start)text.push(sliceUnit(session.project,unit).slice(start,end));
            }
            if(padded&&text.length){e.clipboardData.setData("text/plain",text.join("\n"));e.preventDefault();}
          }} style={prefs.indentWidth?{"--indent":prefs.indentWidth+"px"} as CSSProperties:undefined} data-long-refs={rowNames(session.project,analysis!).some(name=>name.length>=6)} data-lines={drawing?"all":lines} ref={area} role="group" aria-label={t.heading} data-rtl={source!.direction==="rtl"}>
          <DependencyLines reading={reading} zh={zh} drop={pen||reading||busy||drawing||multi||drag?undefined:(child,parent,anchor,side="to")=>{
              if(child.startsWith("ref-")){
                if(!anchor)return;
                const index=Number(child.slice(4));
                const edge=refs.find(r=>r.index===index);
                if(!edge)return;
                try{
                  const pin=toSource(units[numbered.get(parent)!-1],anchor,lang==="zh"?0:1);
                  act({type:"redirect",index,pin,side},side==="from"?parent:edge.from.id);
                }catch(error){feedback(error);}
                return;
              }
              const prev=analysis!.links.find(l=>l.childId===child);
              if(!prev||prev.parentId===parent&&prev.anchor?.start===anchor?.start&&prev.anchor?.end===anchor?.end)return;
              act({type:"connect",parent,arrow:anchor?"word":"phrase",anchor},child);
            }} tree={lines==="tree"&&!drawing} individual={lines==="individual"||lines==="linked"||lines==="all"||!!drawing}
            pick={pen||reading||busy||drawing||multi||drag?undefined:openLine} refresh={JSON.stringify([drag,drawing,fontSize,prefs.spacing,panel,narrow,prefs.indentWidth,details,reading,lines,!!pen])} host={area} analysis={analysis!} selected={selected} rtl={source!.direction==="rtl"}/>
          {units.map((unit, i) => {
            const depth = depths.get(unit.id) ?? 0;
            const parent = parents.get(unit.id);
            const preview=moving.includes(unit.id);
            const at = (unit.indent ?? depth) + (preview?shift:0);
            const aiming=drawing==="phrase"||drawing==="word";
            const available=aiming&&canPoint(analysis!,selected,unit.id);
            const showTarget=drawing==="relative" || available;
            const raw=sliceUnit(session.project,unit);
            const d=unit.decoration,tabs=d?.tabs;
            const phraseText=visualText(raw,tabs);
            const overlay=d&&(d.box||d.washes||d.underlines)?<Ink d={d}/>:null;
            const openHeading=()=>{
              dismiss();setSession({...session,selected:unit.id});setNotice(null);editHeading(unit.id);
            };
            const before=(d?.gap||d?.heading)?<div className="section-space" dir={source!.direction}
              style={{paddingBlockStart:(d.gap??0)*fontSize*prefs.spacing,
                paddingInlineStart:"min("+((reading?40:115)+at*(prefs.indentWidth||52))+"px,45%)"}}>
              {d.heading&&(reading?<h3 className="verse-heading"><bdi>{d.heading}</bdi></h3>:
                <button className="verse-heading" disabled={!!drawing||!!multi||busy} onClick={openHeading}><bdi>{d.heading}</bdi></button>)}
            </div>:null;
            function showWords(field:HTMLTextAreaElement,point?:{x:number;y:number},direct=false){
              const start=sourceOffset(phraseText,field.selectionStart);
              const end=sourceOffset(phraseText,field.selectionEnd);
              let hit:Popup|undefined;
              if(start!==end){
                if(direct)return;
                const node=field.parentElement?.querySelector(".word-shadow")?.firstChild;
                if(!node)return;
                const part=phraseText.slice(start,end);
                const lo=start+part.length-part.trimStart().length,hi=start+part.trimEnd().length;
                if(hi<=lo)return;
                const range=document.createRange();
                range.setStart(node,lo);range.setEnd(node,hi);
                const rect=range.getClientRects()[0];
                if(!rect)return;
                hit={kind:"word",id:unit.id,rect,keyboard:!point,x:rect.left+rect.width/2,top:rect.top,bottom:rect.bottom,
                  split:lo>0,run:{start:lo,end:hi,text:part.trim(),word:true}};
              }else hit=wordPopup(field,unit.id,phraseText,lang,point??{caret:start});
              if(hit?.kind!=="word")return;
              const pin=logicalPin(tabs,hit.run);
              if(pin.start>=pin.end)return;
              if(pen){
                field.setSelectionRange(end,end);
                act({type:"decorate",action:{tool:"pen",pen,range:pin}},unit.id);
              }else if(direct)act({type:"split",offset:pin.start},unit.id);
              else pop({...hit,run:{...hit.run,...pin,text:raw.slice(pin.start,pin.end)}});
            }
            const gid=d?.group;
            const firstInGroup=gid&&units[i-1]?.decoration?.group!==gid;
            const band={"data-bundle":gid,"data-tone":d?.tint,"data-group-first":firstInGroup||undefined,
              "data-group-last":gid&&units[i+1]?.decoration?.group!==gid||undefined};
            const groupTag=firstInGroup&&(reading?<small className="bundle-tag">G{gid}</small>:
              <button className="bundle-tag" title={zh?"选中全组":"Select group"} disabled={!!pen||!!drawing||busy}
                onClick={()=>selectGroup(gid)}>G{gid}</button>);
            const first = unit.spans[0].verseIndex;
            const last = unit.spans[unit.spans.length-1].verseIndex;
            const parts = partRows.get(first)!;
            const part = parts.indexOf(unit.id);
            const suffix = parts.length > 1 && first===last ?
              (part<26?String.fromCharCode(97+part):"·"+(part+1)):"";
            const ref = source!.credit ? citation(source!.verses[first].ref, source!.verses[last].ref)+suffix : "";
            if(d?.hidden){
              return <div key={unit.id} className={reading?"paper-row folded-row":"phrase-row folded-row"} {...band}>
                {groupTag}
                <div className="phrase-body"><i className="grip" aria-hidden="true"/>
                <button className="restore-line" data-unit={unit.id} disabled={!!drawing||!!multi||busy}
                  onClick={()=>act({type:"visibility",hide:false,ids:[unit.id]},unit.id)}>
                  <bdi>{ref||"#"+(i+1)}</bdi> · {zh?"已隐藏，点击显示":"Hidden · Show"}</button></div>
              </div>;
            }
            const link=analysis!.links.find(l=>l.childId===unit.id);
            const pin=link?.anchor;
            const word=parent&&!folded.has(parent)&&pin?wordAt({id:parent,...pin}):undefined;
            const parentLabel=(word?t.word:t.parent)+" "+numbered.get(parent??"")+(word?" · "+word:"");
            const near=!details&&unit.marks?.relation;
            const label = t.row + " " + (i + 1) + " · " + t.level + " " + depth + " · " +
              (parent ? t.parent + " " + numbered.get(parent) : t.none);
            if(reading){
              const refStart=source!.verses[first].ref;
              const marker=readingMarker(refStart,source!.verses[last].ref,part,parts.length,
                !!source!.credit,i+1,first>0?source!.verses[first-1].ref.chapter:undefined);
              const marks=unit.marks;
              const wordLink=!!pin||analysis!.links.some(l=>l.parentId===unit.id&&l.anchor);
              const hasRef=refs.some(r=>r.from.id===unit.id||r.to.id===unit.id);
              return <Fragment key={unit.id}>{before}<div className="paper-row" {...band} dir={source!.direction}
                data-current={selected===unit.id} data-arrow={link?.arrow??"phrase"} data-gap={hasRef||wordLink}>{groupTag}
                <div className="phrase-body" style={{paddingInlineStart:"calc(38px + min("+extra+"px,12%) + min("+at+" * var(--indent), 55%))"}}>
                  <div className="paper-type" style={style}>{overlay}
                    <bdi dir="ltr" className="grip paper-index" aria-hidden="true">{marker.part}</bdi>
                    <div className="read-line" role="group" tabIndex={0} data-unit={unit.id} aria-label={label+" "+ref}
                      onFocus={()=>setSession(prev=>prev&&prev.selected!==unit.id?{...prev,selected:unit.id}:prev)}>
                      {marker.number&&<bdi className="paper-number" dir="ltr">{marker.number}</bdi>}<span className="read-ink" lang={lang}>{phraseText}</span>{marks?.relation&&<bdi
                        className="paper-label" title={m.relation} style={link?.style?.color?{"--ink":link.style.color} as CSSProperties:undefined}>{marks.relation}</bdi>}{marks?.category&&<bdi
                        className="paper-class" title={m.category}>{marks.category}</bdi>}{marks?.memo&&<bdi className="paper-note"
                        title={marks.memo} aria-label={m.note+" · "+marks.memo}>●</bdi>}
                    </div>
                  </div>
                </div>
              </div></Fragment>;
            }
            return <Fragment key={unit.id}>{before}<div className="phrase-row" {...band} data-menu-target={unit.id===menuTarget||undefined} data-current={selected === unit.id}
              data-chain={chain.includes(unit.id)} data-related={unit.id===linkedTo?"anchor":parent===selected?"child":""} data-depth={depth} data-stop={at} data-preview={preview} data-multi={!!multi?.includes(unit.id)} data-referenced={refs.some(r=>r.from.id===unit.id || r.to.id===unit.id)}
              data-pick={showTarget} data-arrow={link?.arrow??"phrase"}>
              {groupTag}<button className="number-tag" dir="ltr" title={label} aria-label={label} aria-pressed={multi?multi.includes(unit.id):undefined} onClick={e=>{
                  if(drawing==="phrase"&&available)target(unit.id);
                  else if(!drawing && !pen && (multi||e.ctrlKey||e.metaKey||e.shiftKey)) pick(unit.id,e.shiftKey);
                  else if(!drawing)focusUnit(unit.id);
                }}>
                <b>{i+1}</b>{ref&&<small>{ref}</small>}
              </button>
              <div className="phrase-body" dir={source!.direction}
                style={{paddingInlineStart:"calc(var(--phrase-inset,34px) + min("+extra+"px,12%) + min(" + at + " * var(--indent), 55%))"}}>
                {at>0&&<span className="depth-guides" aria-hidden="true" style={{insetInlineStart:"calc(20px + min("+extra+"px,12%))",width:"min("+at+" * var(--indent),55%)"}}>
                  {Array.from({length:at},(_,k)=><i key={k}/>)}
                </span>}
                <div className="phrase-text">{overlay}
                {aiming?<button className="grip landing" data-source={selected===unit.id} disabled={!available}
                  aria-label={(zh?"依附整行 ":"Connect to phrase ")+(i+1)}
                  onClick={()=>act({type:"connect",parent:unit.id,arrow:"phrase"})}><i/></button>:
                <PhraseGrip id={unit.id} ui={prefs.language} rtl={source!.direction==="rtl"}
                  level={unit.indent??depth} disabled={!!pen||reading || busy || !!drawing}
                  preview={level=>setDrag(level===null?null:{id:unit.id,level})}
                  move={level=>move(unit.id,level-(unit.indent??depth))}
                  gap={d?.gap??0} space={delta=>act({type:"decorate",action:{tool:"gap",delta}},unit.id)}
                  batch={!!multi} linked={!!link||analysis!.links.some(l=>l.parentId===unit.id)} activate={(_,range)=>pick(unit.id,range)}
                  select={()=>{setSession({...session,selected:unit.id});setChosen("parent");setNotice("gripHint");}}
                  disarm={()=>setNotice(current=>current==="gripHint"?null:current)}
                  menu={(box,keyboard)=>openRow(unit.id,box,keyboard)}
                  merge={!multi&&i>0?()=>act({type:"merge"},units[i-1].id):undefined}/> }
                {drag?.id===unit.id && <small className="drag-readout" role="status">{t.tabs} {at}{moving.length>1?" · "+moving.length+(zh?" 行":" rows"):""}</small>}
                <div className="word-shadow" lang={lang} style={style} aria-hidden="true">{phraseText}</div>
                {showTarget && <div className="word-surface" lang={lang} style={style}>
                  <ArrowTarget arrow={drawing!} characters={lang==="zh"&&characters&&drawing==="relative"}
                    active={origin?.id===unit.id ? visualPin(tabs,origin.pin) : undefined} text={phraseText} lang={lang} choose={pin=>target(unit.id,pin?logicalPin(tabs,pin):undefined)}/>
                </div>}
                {/* Native readOnly hides the caret in Chromium. Keep native navigation,
                  reject mutations and render the authoritative source on each input. */}
                <textarea {...(pen?sweep.events:free.events)} rows={1} value={phraseText} title={pen?(zh?"点字词或跨行拖选标记，Esc 退出":"Click or drag to mark. Esc to exit"):zh?"Alt 拖动字词画自由箭头":"Alt-drag between words for a free arrow"} lang={lang} tabIndex={drawing?-1:0}
                  disabled={!!drawing}
                  aria-readonly="true" inputMode="none" autoComplete="off"
                  onChange={() => setNotice("fixed")} onBeforeInput={e => e.preventDefault()}
                  onCopy={e=>{
                    if(!tabs)return;
                    const el=e.currentTarget;
                    const pin=logicalPin(tabs,{start:sourceOffset(phraseText,el.selectionStart),end:sourceOffset(phraseText,el.selectionEnd)});
                    e.clipboardData.setData("text/plain",raw.slice(pin.start,pin.end));e.preventDefault();
                  }}
                  onCut={e => e.preventDefault()} onPaste={e => e.preventDefault()} onDrop={e => e.preventDefault()}
                  aria-label={label+" "+ref} aria-describedby="phrase-tip" data-unit={unit.id} spellCheck={false}
                  style={style} onFocus={() => {setChosen("parent");setMulti(null);setSession(prev => prev && ({ ...prev, selected: unit.id }));}}
                  onClick={e=>{
                    if(pen&&sweep.consumed.current){sweep.consumed.current=false;return;}
                    if(!pen&&free.suppress.current){free.suppress.current=false;return;}
                    if(e.shiftKey||e.altKey||(!pen&&e.detail!==1)||busy||pending)return;
                    if(pen&&(e.ctrlKey||e.metaKey))return;
                    showWords(e.currentTarget,{x:e.clientX,y:e.clientY},e.ctrlKey||e.metaKey);
                  }}
                  onKeyDown={e => {
                    if(pen&&!e.nativeEvent.isComposing){
                      if(e.key==="Enter"||e.key==="F10"&&e.shiftKey){e.preventDefault();showWords(e.currentTarget);return;}
                      if(e.key==="Escape"||e.key==="Tab")return;
                    }
                    if(e.key==="F10"&&e.shiftKey){
                      e.preventDefault();
                      showWords(e.currentTarget);return;
                    }
                    if(e.key===" "&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey&&!e.nativeEvent.isComposing){
                      e.preventDefault();
                      if(!e.repeat&&!multi&&!drawing&&!drag&&!busy&&!pending&&!layer)switchReading();
                      return;
                    }
                    if (e.nativeEvent.isComposing || e.ctrlKey || e.metaKey || (e.key==="Escape" && (calm||finding))) return;
                    if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
                      const dest = units[i + (e.key === "ArrowUp" ? -1 : 1)];
                      if (dest) focusUnit(dest.id);
                    } else if (e.altKey) return;
                    else if (e.key === "Backspace" || e.key === "Delete" || e.key.length === 1) setNotice("fixed");
                    else if (e.key === "Enter") act("split");
                    else if (e.key === "Tab") act({type:e.shiftKey ? "outdent" : "indent"});
                    else if (e.key === "Escape") firstTool.current?.focus();
                    else return;
                    e.preventDefault();
                  }} />
                </div>
              </div>
              <div className="row-tags">
                {near&&<button className="map-relation" title={near}
                  data-custom={!!link?.style?.color} style={link?.style?.color?{"--label-ink":link.style.color} as CSSProperties:undefined} aria-label={m.relation+" "+(i+1)+" · "+near}
                  disabled={!!drawing||!!multi||reading} onClick={()=>inspect(unit.id)}><bdi>{near}</bdi></button>}
                {unit.marks && (!near||unit.marks.category||unit.marks.memo) && <button className="annotation" disabled={reading||!!drawing||!!multi}
                  title={unit.marks.memo||m.details} aria-label={[m.details,i+1,unit.marks.relation,unit.marks.category,unit.marks.memo&&m.note].filter(Boolean).join(" · ")}
                  onClick={()=>inspect(unit.id)}>
                  {!near && unit.marks.relation && <bdi className="role-tag">{unit.marks.relation}</bdi>}
                  {unit.marks.category && <bdi className="class-tag">{unit.marks.category}</bdi>}
                  {unit.marks.memo && <svg width="15" height="15" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                    <path d="M3 2.5h12v10H9l-4 3v-3H3zM6 6h6M6 9h4"/>
                  </svg>}
                </button>}
              {parent ? <button className="phrase-parent" disabled={!!drawing} aria-label={parentLabel}
                title={word?parentLabel:link?.arrow?t[link.arrow]:t.parent} onClick={() => {
                  if(!pin){focusUnit(parent);return;}
                  const dest=units[numbered.get(parent)!-1];
                  const text=visualText(sliceUnit(session.project,dest),dest.decoration?.tabs);
                  const targetPin=visualPin(dest.decoration?.tabs,pin);
                  const caret=(offset:number)=>text.slice(0,offset).replace(/\r\n/g,"\n").length;
                  focusUnit(parent,caret(targetPin.start),caret(targetPin.end));
                }}><span aria-hidden="true" style={selected!==unit.id?{color:link?.style?.color}:undefined}>{(numbered.get(parent) ?? 0) < i + 1 ? "↑" : "↓"}</span>
                <span className="phrase-full">{link?.arrow&&link.arrow!=="phrase"?t[link.arrow]:t.parent}</span> {numbered.get(parent)}</button> :
                <span className="root-label">{t.root}</span>}
              </div>
            </div></Fragment>;
          })}
        </div>
      </main>
      {panel && !pen && !calm && !hidden && <MarkPanel row={idx+1} units={multi ? units.filter(u=>multi.includes(u.id)) : [units[idx]]}
        batch={!!multi} lang={prefs.language} narrow={narrow} drawing={!!drawing} disabled={busy||!!pending}
        lines={choices} target={chosen} select={setChosen} close={()=>{setPanel(false);typing.current=null;}}
        change={mark} stopTyping={()=>{typing.current=null;}} error={warning && notice?t[notice]:undefined}/>}
      </div>
    </>}
    {free.preview}
    {session&&heading&&heading===selected&&<HeadingForm zh={zh} initial={units[idx].decoration?.heading??""}
      close={()=>{editHeading(undefined);focusUnit(selected);}}
      save={text=>{editHeading(undefined);act({type:"decorate",action:{tool:"heading",text}});}}/>}
    {session&&popup&&popup.id===selected&&!logic&&!reading&&!pending&&!busy&&!layer&&!drawing&&!multi&&
      <PhraseActions at={popup} zh={zh} name={rowNames(session.project,analysis!)[idx]} marks={units[idx].marks}
        level={tabStop} count={group.length} minimum={tabStop-Math.min(...stops)}
        maximum={tabStop+32-Math.max(...stops)} previous={alignTo} depth={depths.get(selected)!}
        positionAt={at=>{dismiss();move(selected,at-tabStop);}}
        nudges={arrowIndex===undefined?[]:(["from","to"] as const).flatMap(side=>([-1,1] as const).map(dir=>{
          const pin=stepPin(session.project,arrowIndex,side,dir);
          return {side,dir,word:pin?source!.verses[pin.verseIndex].text.slice(pin.start,pin.end):undefined,
            run:()=>{if(pin)act({type:"redirect",index:arrowIndex,side,pin});}};
        }))}
        hide={()=>act({type:"visibility",ids:[selected],hide:true})}
        tint={tone=>act({type:"tint",ids:[selected],tone})}
        pickGroup={()=>currentGroup&&selectGroup(currentGroup)}
        ungroup={()=>currentGroup&&act({type:"unbundle",group:currentGroup})}
        redirect={side=>{
          if(popup.kind!=="line"||typeof popup.target!=="number")return;
          dismiss();setOrigin(null);setRepin({index:popup.target,side});setCharacters(lang==="zh");setDrawing("relative");
        }}
        reverse={()=>{if(popup.kind==="line"&&typeof popup.target==="number")act({type:"reverse",index:popup.target});}}
        d={units[idx].decoration} apply={action=>act({type:"decorate",action})}
        heading={()=>{dismiss();editHeading(selected);}}
        index={idx} many={units.length>1} dismiss={dismiss}
        split={()=>{if(popup.kind==="word"){dismiss();act({type:"split",offset:popup.run.start});}}}
        merge={()=>{dismiss();if(idx>0)act({type:"merge"},units[idx-1].id);}}
        draw={()=>{
          dismiss();setNotice(null);
          if(popup.kind==="word"){
            const {start,end}=popup.run;
            setOrigin({id:selected,pin:{start,end}});setCharacters(lang==="zh");setDrawing("relative");
          }else{startDrawing(selected);setDrawing("word");}
        }}
        search={()=>{if(popup.kind==="word"){dismiss();find(true,popup.run.text);
          requestAnimationFrame(()=>document.querySelector<HTMLInputElement>(".sf-find input")?.select());}}}
        inspect={field=>{dismiss();inspect(selected,popup.kind==="line"?popup.target:"parent",
          field==="line"?".stroke-set":field==="memo"?".memo-set":"."+field);}}
        change={(field,text)=>{dismiss(true);mark({type:"mark",field,text});}}
        lineKind={popup.kind==="line"?choices.find(c=>c.target===popup.target)?.kind:undefined}
        lineName={popup.kind==="line"?choices.find(c=>c.target===popup.target)?.title:undefined}
        style={popup.kind==="line"?choices.find(c=>c.target===popup.target)?.style:undefined}
        reuse={()=>{if(popup.kind==="line"){
          ink({...choices.find(c=>c.target===popup.target)?.style});dismiss(true);
        }}}
        paint={style=>{
          if(popup.kind!=="line")return;
          const old=choices.find(c=>c.target===popup.target)?.style;
          if(old?.weight!==style.weight||old?.pattern!==style.pattern||old?.color!==style.color)
            mark({type:"line",target:popup.target,style});
        }}
        remove={()=>{if(popup.kind==="line"){dismiss();
          act(popup.target==="parent"?{type:"connect",parent:null,arrow:"phrase"}:{type:"removeReference",index:popup.target});}}}/>}
    <footer>{brush&&<button className="brush-on" onClick={()=>ink(undefined)}>
      <span style={{color:brush.color??"var(--sf-accent)"}}>↰</span>{zh?"沿用样式一次":"Reuse style once"} ×</button>}
      <span role="status" className={warning ? "error" : ""}>
      {busy ? t.busy : notice ? t[notice] : !session ? t.library : !dirty||stored ? t.ready : draft.enabled&&draft.status==="writing"?t.busy:t.scratch}</span>
      <div className="spacer" />
      {hasLayout&&!logic&&!reading&&<small className="layout-version" title={zh?"带排版的副本请用 M5.11 或更高版本打开":"Formatted projects require M5.11 or later"}>{zh?"含排版 · M5.13":"Layout · M5.13"}</small>}
      {bytes>=maxBytes/16&&<span className="file-budget" title={zh?"当前项目大小":"Current file size"}>{(bytes/1024).toFixed(1)} / {maxBytes/1024} KiB</span>}
      {session?<button className="local-state" data-state={draft.status} onClick={()=>setLayer("projects")}>
        {draft.enabled||stored||draft.status==="error"?localText[draft.status]:(zh?"自动保存已关":"Autosave off")}</button>:
        <button className="local-state" onClick={()=>setLayer("projects")}>{draft.enabled?(zh?"编辑时自动保存到本机":"Autosave edits locally"):(zh?"本机自动保存已关":"Autosave off")}</button>}
      {dirty && (!stored||downloaded===session?.project) && <span>{session && downloaded === session.project ? t.verify : t.unsaved}</span>}
      {session && !logic && <span>{t.current} {idx + 1} / {units.length}</span>}
    </footer>
    {layer==="projects"&&<DraftLibrary zh={zh} library={draft} current={session?.project} onOpen={resume} close={()=>setLayer(null)}/>}
    {layer==="proof"&&reading&&session&&<ReadingProof area={area} title={session.project.title}
      credit={source?.credit??""} zh={zh} close={()=>setLayer(null)}/>}
    {layer==="report"&&session&&<Report zh={zh} project={session.project} logic={logic} close={()=>setLayer(null)}/>}
    <dialog ref={dialog} aria-labelledby="leave-title" onCancel={() => setPending(null)}>
      <h2 id="leave-title">{t.discard}</h2><p>{stored?(zh?"本机草稿已保留。离开后仍可从「本机项目」打开。":"Your draft will remain in Projects."):t.caution}</p>
      <div><button className="primary" onClick={() => setPending(null)}>{t.stay}</button>
        <button onClick={() => pending && replace(pending)}>{stored?(zh?"离开":"Leave"):t.leave}</button></div>
    </dialog>
  </div>;
}
