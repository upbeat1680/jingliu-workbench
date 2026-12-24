import {strokes,type Edge} from "./spanTools.ts";
import type {Pen} from "./pen.ts";
import {changeSet,members,type SetEdit} from "./sets.ts";
import {decorate,splitDecor,joinDecor,type FormatAction,type Decoration} from "./decoration.ts";
import {combine,partition} from "./spans.ts";
import { joinMarks, setMark, withStyle, type MarkOp } from "./marks.ts";
import { moveDelta } from "./connections.ts";
import { check, type WordReference, type Anchor, type LineStyle, type ArrowKind } from "./model.ts";
import { ancestry, separator, sliceUnit, maxText, maxUnits, type Language, type PhraseProject } from "./phrases.ts";
import { serializeDocument } from "./project.ts";

type Snapshot = { project: PhraseProject; selected: string };
export type Editor = Snapshot & { past: Snapshot[]; future: Snapshot[] };
export type Edit = MarkOp | SetEdit
  | {type:"stroke";pen:Pen;start:Edge;end:Edge}
  | {type:"redirect";index:number;pin:import("./model.ts").WordPin;side:"from"|"to"}
  | {type:"reverse";index:number}
  | {type:"decorate";action:FormatAction}
  | { type: "split"; offset: number }
  | { type: "position"; at:number }
  | { type: "move"; ids:string[]; delta:number }
  | { type: "reference"; edge:WordReference }
  | { type: "removeReference"; index:number }
  | { type: "connect"; parent:string|null; arrow:ArrowKind; anchor?:Anchor }
  | { type: "merge" | "indent" | "outdent" }
  | { type: "attach"; parent: string | null };

export function createPassage(title: string, lang: Language, text: string, id: string): PhraseProject {
  check(text.length <= maxText, "limit");
  const project: PhraseProject = {
    schemaVersion: 1, title, id, updatedAt: new Date().toISOString(),
    sources: [{
      id: lang, editionId: "paste", editionVersion: "1", direction: lang === "he" ? "rtl" : "ltr",
      verses: [{ ref: { book: "Passage", chapter: 1, verse: 1 }, text }],
    }],
    analyses: [{
      id: "phrases", kind: "phrase", baseSourceId: lang, links: [], alignments: [],
      units: [{ id: "u1", spans: [{ sourceId: lang, verseIndex: 0, start: 0, end: text.length }] }],
    }],
  };
  serializeDocument(project);
  return project;
}

export function startEditor(project: PhraseProject): Editor {
  serializeDocument(project);
  return { project, selected: project.analyses[0].units[0].id, past: [], future: [] };
}

function snapshot({ project, selected }: Editor): Snapshot {
  return { project, selected };
}

export function travel(e: Editor, direction: "undo" | "redo"): Editor {
  const { past, future } = e;
  if (direction === "undo") {
    return past.length ? { ...past[past.length - 1], past: past.slice(0, -1), future: [snapshot(e), ...future] } : e;
  }
  return future.length ? { ...future[0], past: [...past, snapshot(e)], future: future.slice(1) } : e;
}

// A textarea exposes LF even when a loaded snapshot contained CRLF.
export function sourceOffset(text: string, caret: number) {
  check(Number.isInteger(caret) && caret >= 0, "boundary");
  let i = 0;
  for (let j = 0; j < caret; j++) {
    check(i < text.length, "boundary");
    i += text[i] === "\r" && text[i + 1] === "\n" ? 2 : 1;
  }
  return i;
}

// An explicit drawing style is applied in the same validated undo step.
export function edit(e: Editor, op: Edit, brush?:LineStyle): Editor {
  const { project, selected } = e;
  const a = project.analyses[0];
  const units = a.units.slice();
  const i = units.findIndex(u => u.id === selected);
  check(i >= 0, "reference");
  const spans = units[i].spans;
  let focus = selected;
  let links = a.links;
  let references = a.references;
  const oldStyle=links.find(l=>l.childId===selected)?.style;
  const carry=oldStyle ? {style:oldStyle} : {};
  const ink=brush&&Object.keys(brush).length?{style:{...brush}}:{};
  function applyStyle(at:number,style?:Decoration){
    const next={...units[at]};
    if(style)next.decoration=style;
    else delete next.decoration;
    units[at]=next;
  }
  if(op.type==="bundle"||op.type==="unbundle"||op.type==="visibility"||op.type==="tint"){
    changeSet(units,op);
    if(op.type==="visibility"&&op.hide&&units[i].decoration?.hidden)
      focus=[...units.slice(i+1),...units.slice(0,i).reverse()].find(u=>!u.decoration?.hidden)?.id??selected;
    if(JSON.stringify(units)===JSON.stringify(a.units))return e;
  }else if(op.type==="redirect"||op.type==="reverse"){
    check(references&&Number.isInteger(op.index)&&references[op.index],"reference");
    const old=references[op.index];
    const next=op.type==="reverse"?{...old,from:old.to,to:old.from}:{...old,[op.side]:{...op.pin}};
    if(JSON.stringify(old)===JSON.stringify(next))return e;
    references=references.map((r,n)=>op.index===n?next:r);
  }else if(op.type==="stroke"){
    const touched=new Map(strokes(project,op.start,op.end).map(({id,...range})=>[id,range]));
    for(const [n,u] of units.entries()){
      const range=touched.get(u.id);
      if(range)applyStyle(n,decorate(u.decoration,{tool:"pen",pen:op.pen,range},sliceUnit(project,u)));
    }
    if(JSON.stringify(units)===JSON.stringify(a.units))return e;
    focus=op.end.id;
  }else if(op.type==="decorate"){
    const before=units[i].decoration;
    const next=decorate(before,op.action,sliceUnit(project,units[i]));
    if(JSON.stringify(before)===JSON.stringify(next))return e;
    applyStyle(i,next);
  } else if (op.type === "mark" || op.type === "classify") {
    const ids=new Set(op.type==="mark"?[selected]:op.ids);
    check(ids.has(selected) && units.filter(u=>ids.has(u.id)).length===ids.size,"reference");
    const field=op.type==="mark"?op.field:"category";
    if (op.type==="classify")check(ids.size===op.ids.length,"reference");
    if (!units.some(u=>ids.has(u.id) && (u.marks?.[field]??"")!==op.text)) return e;
    units.forEach((u,n)=>{if(ids.has(u.id))units[n]=setMark(u,field,op.text);});
  } else if (op.type === "line") {
    if (op.target==="parent") {
      check(links.some(l=>l.childId===selected),"reference");
      links=links.map(l=>l.childId===selected?withStyle(l,op.style):l);
    } else {
      check(references && Number.isInteger(op.target) && references[op.target],"reference");
      references=references.map((r,n)=>n===op.target?withStyle(r,op.style):r);
    }
  } else if (op.type === "caption") {
    check(references && Number.isInteger(op.index) && references[op.index],"reference");
    references=references.slice();
    const ref={...references[op.index]};
    if(op.text)ref.caption=op.text;
    else delete ref.caption;
    references[op.index]=ref;
  } else if (op.type === "reference") {
    references = [...(references ?? []), {...structuredClone(op.edge),...ink}];
    check(references.length <= maxUnits, "limit");
  } else if (op.type === "removeReference") {
    check(references && Number.isInteger(op.index) && references[op.index], "reference");
    references = references.filter((_, i) => i !== op.index);
  } else if (op.type === "move") {
    const ids = new Set(op.ids);
    const depths = ancestry(a).depths;
    const group = units.filter(u => ids.has(u.id));
    check(group.length === op.ids.length && ids.has(selected), "reference");
    const delta = moveDelta(group.map(u => u.indent ?? depths.get(u.id)!), op.delta);
    if (!delta) return e;
    units.forEach((u, n) => {
      if (ids.has(u.id)) units[n] = { ...u, indent: (u.indent ?? depths.get(u.id)!) + delta };
    });
  } else if (op.type === "position") {
    check(Number.isInteger(op.at) && op.at>=0 && op.at<=32,"limit");
    if (op.at===(units[i].indent ?? ancestry(a).depths.get(selected))) return e;
    units[i]={...units[i],indent:op.at};
  } else if (op.type === "connect") {
    // Drawing an arrow must not undo a tab stop previously set by hand.
    const depths=ancestry(a).depths;
    links=links.filter(l=>l.childId!==selected);
    if (op.parent!==null) links.push({childId:selected,parentId:op.parent,arrow:op.arrow,...(brush?ink:carry),
      ...(op.anchor ? {anchor:{...op.anchor}} : {})});
    const nextDepths=ancestry({...a,links}).depths;
    for (let j=0;j<units.length;j++) {
      const u=units[j];
      if (u.indent===undefined && depths.get(u.id)!==nextDepths.get(u.id))
        units[j]={...u,indent:depths.get(u.id)!};
    }
  } else if (op.type === "split") {
    check(units.length < maxUnits, "limit");
    check(Number.isInteger(op.offset) && op.offset > 0 && op.offset < sliceUnit(project, units[i]).length, "boundary");
    const {left,right}=partition(spans,op.offset,separator(project).length);
    const ids = new Set(units.map(u => u.id));
    let n = 1;
    while (ids.has("u" + n)) n++;
    focus = "u" + n;
    const rightUnit = { id:focus, spans:right, ...(units[i].indent===undefined ? {} : {indent:units[i].indent}) };
    units.splice(i, 1, { ...units[i], spans:left }, rightUnit);
    const cut=sliceUnit(project,units[i]).length;
    const rightStart=sliceUnit(project,a.units[i]).length-sliceUnit(project,rightUnit).length;
    if(a.units[i].decoration){
      const [l,r]=splitDecor(a.units[i].decoration,sliceUnit(project,a.units[i]),cut,rightStart);
      applyStyle(i,l);applyStyle(i+1,r);
    }
    links=links.map(link=>{
      const pin=link.anchor;
      if (link.parentId!==selected || !pin || pin.end<=cut) return link;
      check(pin.start>=rightStart,"pin");
      return {...link,parentId:focus,anchor:{start:pin.start-rightStart,end:pin.end-rightStart}};
    });
  } else if (op.type === "merge") {
    const next = units[i + 1];
    check(next, "boundary");
    check(!links.some(l => l.childId === next.id || l.parentId === next.id), "linked");
    const joined=combine(spans,next);
    const merged={...joinMarks(units[i],next),spans:joined};
    const offset=sliceUnit(project,merged).length-sliceUnit(project,next).length;
    const combined=joinDecor(units[i].decoration,next.decoration,offset);
    units.splice(i,2,merged);
    applyStyle(i,combined);
    if(combined?.group&&members(units,combined.group).length===1)changeSet(units,{type:"unbundle",group:combined.group});
  } else {
    const { parents } = ancestry(a);
    const old = parents.get(selected) ?? null;
    let parent: string | null;
    if (op.type === "attach") parent = op.parent;
    else if (op.type === "outdent") parent = old ? parents.get(old) ?? null : null;
    else {
      // Indent under the closest preceding sibling, skipping its descendants.
      const sibling = units.slice(0, i).reverse().find(u => (parents.get(u.id) ?? null) === old);
      check(sibling, "reference");
      parent = sibling.id;
    }
    if (parent === old) return e;
    if (op.type!=="attach") {
      const {indent: _manual, ...unit}=units[i];
      units[i]=unit;
    }
    links = links.filter(l => l.childId !== selected);
    if (parent !== null) links.push({ childId: selected, parentId: parent, ...carry });
  }
  const nextAnalysis = { ...a, units, links };
  if (references?.length) nextAnalysis.references = references;
  else delete nextAnalysis.references;
  const next: PhraseProject = {
    ...project, analyses: project.analyses[1]?[nextAnalysis,project.analyses[1]]:[nextAnalysis], updatedAt: new Date().toISOString(),
  };
  // Includes byte budget, exact coverage, grapheme and cycle checks before committing.
  serializeDocument(next);
  return { project: next, selected: focus, past: [...e.past.slice(-99), snapshot(e)], future: [] };
}
