import {verifySets} from "./sets.ts";
import {validateDecoration} from "./decoration.ts";
import {startKey,endKey} from "./parallel.ts";
import { keys, coordinate, fits, type RelationId } from "./relations.ts";
import { maxLabel, maxMemo } from "./marks.ts";
import { connections } from "./connections.ts";
import { check, ProjectError, type Sample, type Source } from "./model.ts";
import { ancestry, sliceUnit, boundaries, languages, maxText, maxUnits, type PhraseProject } from "./phrases.ts";
import { forest } from "./tree.ts";

export const maxBytes = 1024 * 1024;
type Fields = Record<string, unknown>;

function fields(value: unknown, keys: string): asserts value is Fields {
  check(value && typeof value === "object" && !Array.isArray(value));
  const allowed = keys.split(" ");
  check(Object.keys(value).every(key => allowed.includes(key)));
}

function list(value: unknown, min: number, max = min): asserts value is unknown[] {
  check(Array.isArray(value) && value.length >= min && value.length <= max);
}

function string(value: unknown, max = 120): asserts value is string {
  check(typeof value === "string" && value.trim() && value.length <= max);
  check(!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff]/u.test(value));
}

function positive(value: unknown) {
  check(typeof value === "number" && Number.isSafeInteger(value) && value > 0);
}

function source(value: unknown, column: number): asserts value is Source {
  fields(value, "id editionId editionVersion direction verses");
  const languages = [["zh"], ["he", "el"], ["en"]];
  string(value.id);
  check(languages[column].includes(value.id) && value.direction === (value.id === "he" ? "rtl" : "ltr"));
  string(value.editionId);
  string(value.editionVersion);
  list(value.verses, 1, 32);
  for (const verse of value.verses) {
    fields(verse, "ref text");
    fields(verse.ref, "book chapter verse part");
    string(verse.ref.book);
    positive(verse.ref.chapter);
    positive(verse.ref.verse);
    if ("part" in verse.ref) string(verse.ref.part, 8);
    string(verse.text, 1024);
  }
}

// A whole verse part per row guarantees both offsets are grapheme boundaries.
function whole(spans: unknown, source: Source, index: number) {
  list(spans, 1);
  const [span] = spans;
  fields(span, "sourceId verseIndex start end");
  check(span.sourceId === source.id && span.verseIndex === index &&
    span.start === 0 && span.end === source.verses[index].text.length, "reference");
}

function node(value: unknown) {
  fields(value, "id kind unitId children relationId note");
  string(value.id);
  if (value.kind === "unit") {
    fields(value, "id kind unitId");
    string(value.unitId);
    return;
  }
  fields(value, "id kind children relationId note");
  check(value.kind === "group" && [null, "series", "concession", "purpose"].some(r => r === value.relationId));
  if ("note" in value) string(value.note, 1024);
  list(value.children, 2, 32);
  for (const child of value.children) {
    fields(child, "nodeId role");
    string(child.nodeId);
    check(["peer", "nucleus", "dependent", "unassigned"].some(role => role === child.role));
  }
}

function header(value: unknown): asserts value is Fields {
  fields(value, "schemaVersion id title updatedAt sources analyses");
  check(value.schemaVersion === 1, "version");
  string(value.id);
  string(value.title);
  string(value.updatedAt);
  check(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value.updatedAt) &&
    Number.isFinite(Date.parse(value.updatedAt)));
}

function validate(value: unknown): asserts value is Sample {
  header(value);
  list(value.sources, 3);
  const sources = value.sources.map((item, i) => {
    source(item, i);
    return item;
  });
  list(value.analyses, 1);
  const [a] = value.analyses;
  fields(a, "kind id baseSourceId units nodes roots alignments");
  string(a.id);
  check(a.kind === "logic" && a.baseSourceId === sources[0].id);
  const count = sources[0].verses.length;
  check(sources.every(s => s.verses.length === count), "reference");
  list(a.units, count);
  const ids = a.units.map((unit, i) => {
    fields(unit, "id spans note");
    string(unit.id);
    if ("note" in unit) string(unit.note, 1024);
    whole(unit.spans, sources[0], i);
    return unit.id;
  });
  list(a.alignments, count * 2);
  const pairs = new Set<string>();
  for (const alignment of a.alignments) {
    fields(alignment, "unitIds targetSourceId spans confirmed");
    check(alignment.confirmed === true);
    list(alignment.unitIds, 1);
    const [id] = alignment.unitIds;
    string(id);
    const index = ids.indexOf(id);
    const target = sources.slice(1).find(s => s.id === alignment.targetSourceId);
    check(target && index >= 0, "reference");
    whole(alignment.spans, target, index);
    pairs.add(target.id + index);
  }
  check(pairs.size === count * 2, "reference");
  list(a.nodes, count, 2 * count - 1);
  a.nodes.forEach(node);
  list(a.roots, 1, count);
  a.roots.forEach(id => string(id));
}

function decode(text: string): unknown {
  check(text.length <= maxBytes && new TextEncoder().encode(text).length <= maxBytes, "size");
  let value: unknown;
  try {
    value = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw new ProjectError("format");
  }
  return value;
}

export function parseProject(text: string): Sample {
  const value = decode(text);
  validate(value);
  forest(value.analyses[0]);
  return value;
}

export function serializeProject(project: Sample): string {
  const text = JSON.stringify(project);
  parseProject(text);
  return text;
}

// M1 is a disjoint subset of the existing v1 model. M0 validation stays strict.
export type DocumentProject = Sample | PhraseProject;
export function isPhrase(p: DocumentProject): p is PhraseProject {
  return p.analyses[0].kind === "phrase";
}

function markText(value: unknown, multiline=false) {
  check(typeof value==="string" && value.length>0 && value.length<=(multiline?maxMemo:maxLabel));
  check(!/[\u0000-\u0008\u000b-\u001f\u007f\ud800-\udfff]/u.test(value));
  if(!multiline)check(!/[\n\t\u2028\u2029]/.test(value));
}

function lineStyle(value: unknown) {
  fields(value,"color pattern weight");
  check(Object.keys(value).length);
  if ("color" in value) check(typeof value.color==="string" && /^#[a-fA-F0-9]{6}$/.test(value.color));
  if ("pattern" in value) check(value.pattern==="dash" || value.pattern==="dot");
  if ("weight" in value) check(value.weight==="thin" || value.weight==="bold");
}

type Verses = {text:string; offsets:Set<number>}[];
function validateUnits(units:unknown,verses:Verses,sourceId:unknown,phrase:boolean):asserts units is unknown[] {
  list(units, 1, maxUnits);
  let cursor = 0, index = 0;
  const ids = new Set<string>();
  for (const unit of units) {
    fields(unit, phrase?"id spans indent marks decoration":"id spans");
    if ("marks" in unit) {
      fields(unit.marks,"relation category memo");
      check(Object.keys(unit.marks).length);
      for(const [key,text] of Object.entries(unit.marks)) markText(text,key==="memo");
    }
    if ("indent" in unit) check(typeof unit.indent==="number" && Number.isInteger(unit.indent) &&
      unit.indent>=0 && unit.indent<=32);
    string(unit.id);
    check(/^u[1-9][0-9]{0,8}$/.test(unit.id) && !ids.has(unit.id), "reference");
    ids.add(unit.id);
    list(unit.spans, 1, verses.length);
    let previous = -1;
    for (const span of unit.spans) {
      fields(span, "sourceId verseIndex start end");
      check(index < verses.length && previous !== index && span.sourceId === sourceId &&
        span.verseIndex === index && span.start === cursor, "reference");
      previous = index;
      const { text, offsets } = verses[index];
      const end = span.end;
      check(typeof end === "number" && offsets.has(end) && end > cursor && text.slice(cursor, end).trim(), "boundary");
      cursor = end;
      if (cursor === text.length) { index++; cursor = 0; }
    }
  }
  check(index === verses.length && cursor === 0, "reference");
}

function validateLogic(value:unknown,verses:Verses,sourceId:unknown,otherId:unknown) {
  fields(value,"id kind baseSourceId units nodes roots alignments summary");
  check(value.kind==="logic" && value.id===(otherId==="logic"?"discourse":"logic") && value.baseSourceId===sourceId);
  list(value.alignments,0,2*maxUnits);
  validateUnits(value.units,verses,sourceId,false);
  const count=value.units.length;
  list(value.nodes,count,2*count-1);
  list(value.roots,1,count);
  value.roots.forEach(id=>string(id));
  if ("summary" in value)markText(value.summary,true);
  for(const n of value.nodes){
    fields(n,"kind id unitId children relationId note");
    string(n.id);
    if(n.kind==="unit"){
      fields(n,"kind id unitId");
      check(n.unitId===n.id && /^u[1-9][0-9]{0,8}$/.test(n.id),"reference");
      continue;
    }
    fields(n,"kind id children relationId note");
    check(n.kind==="group" && /^g[1-9][0-9]{0,8}$/.test(n.id),"tree");
    if("note" in n)markText(n.note,true);
    const id=n.relationId;
    check(id===null || keys.some(k=>k===id));
    list(n.children,2,count);
    const rel=id as RelationId|null;
    check(fits(rel,n.children.length),"arity");
    const roles=n.children.map(c=>{
      fields(c,"nodeId role");
      string(c.nodeId);
      return c.role;
    });
    if (rel===null || coordinate(rel)) check(roles.every(r=>r===(rel?"peer":"unassigned")),"tree");
    else if(rel==="bilateral")check(roles[0]==="nucleus" && roles[1]==="dependent" && roles[2]==="nucleus","tree");
    else check(roles.includes("nucleus")&&roles.includes("dependent"),"tree");
  }
}

function checkedSource(s:unknown){
  fields(s, "id editionId editionVersion direction verses credit");
  check(languages.some(lang => s.id === lang) && s.direction === (s.id === "he" ? "rtl" : "ltr"));
  const legacy = s.editionId === "paste";
  if (legacy) check(s.editionVersion === "1" && !("credit" in s));
  else {
    const editions = { zh:"cmn-cu89s", he:"hboWLC", el:"grcsbl", en:"engwebp" };
    check(s.editionId === editions[s.id as keyof typeof editions]);
    string(s.editionVersion);
    string(s.credit, 1000);
  }
  list(s.verses, 1, legacy ? 1 : maxUnits);
  let book = "", chapter = 0, number = 0, length = 0;
  const verses = s.verses.map(verse => {
    fields(verse, "text ref");
    fields(verse.ref, "book chapter verse part");
    const ref = verse.ref;
    if (legacy) check(ref.book === "Passage" && ref.chapter === 1 && ref.verse === 1 && !("part" in ref));
    else {
      string(ref.book, 3);
      check(/^[1-3A-Z][A-Z0-9]{2}$/.test(ref.book) && (!book || ref.book === book), "reference");
      book = ref.book;
      positive(ref.chapter); positive(ref.verse);
      check(typeof ref.chapter === "number" && ref.chapter <= 150 && typeof ref.verse === "number" && ref.verse <= 176);
      check((ref.chapter === chapter && ref.verse > number) || ref.chapter === chapter + 1 || chapter === 0, "reference");
      chapter = ref.chapter; number = ref.verse;
      if ("part" in ref) {
        string(ref.part, 4);
        check(/^–[1-9][0-9]{0,2}$/.test(ref.part) && +ref.part.slice(1) > number && +ref.part.slice(1) <= 176);
        number = +ref.part.slice(1);
      }
    }
    string(verse.text, maxText);
    length += verse.text.length;
    check(length <= maxText, "limit");
    return { text:verse.text, offsets:boundaries(verse.text) };
  });
  return {source:s as Source,verses};
}

function checkColumns(value:Fields,ids:string[],base:Source,columns:ReturnType<typeof checkedSource>[]) {
  const cells=value.alignments;
  list(cells,0,2*maxUnits);
  const seen=new Set([base.id]);
  let pos=0;
  for(const {source,verses} of columns){
    check(base.credit && source.credit && !seen.has(source.id),"reference");
    seen.add(source.id);
    const first=base.verses[0].ref,last=base.verses.at(-1)!.ref;
    for(const {ref} of source.verses){
      check(ref.book===first.book && endKey(ref)>=startKey(first) && startKey(ref)<=endKey(last),"reference");
    }
    let row=0,verse=0,cursor=0;
    while(row<ids.length){
      const cell=cells[pos++];
      fields(cell,"targetSourceId unitIds spans confirmed");
      check(cell.targetSourceId===source.id && typeof cell.confirmed==="boolean","reference");
      list(cell.unitIds,1,ids.length);
      for(const id of cell.unitIds)check(id===ids[row++],"reference");
      list(cell.spans,0,verses.length);
      let prior=-1;
      for(const span of cell.spans){
        fields(span,"sourceId verseIndex start end");
        check(span.sourceId===source.id && prior!==verse && verse<verses.length &&
          span.verseIndex===verse && span.start===cursor,"reference");
        prior=verse;
        const {text,offsets}=verses[verse];
        const end=span.end;
        check(typeof end==="number" && end>cursor && offsets.has(end) && text.slice(cursor,end).trim(),"boundary");
        cursor=end;
        if(end===text.length){verse++;cursor=0;}
      }
    }
    check(verse===verses.length && !cursor,"reference");
  }
  check(pos===cells.length,"reference");
}

function validatePhrase(p: Fields): asserts p is PhraseProject {
  list(p.sources,1,3);
  const [{source:s,verses},...others]=p.sources.map(checkedSource);
  list(p.analyses, 1, 2);
  const [a] = p.analyses;
  fields(a, "id kind baseSourceId units links alignments references");
  string(a.id);
  check(a.kind === "phrase" && a.baseSourceId === s.id);
  list(a.alignments, 0);
  validateUnits(a.units,verses,s.id,true);
  if (p.analyses.length===2) {
    const logic=p.analyses[1];
    validateLogic(logic,verses,s.id,a.id);
    const checked=logic as import("./model.ts").LogicAnalysis;
    checkColumns(logic as Fields,checked.units.map(u=>u.id),s,others);
  }else check(!others.length);
  if ("references" in a) {
    list(a.references, 0, maxUnits);
    const seen = new Set<string>();
    for (const ref of a.references) {
      fields(ref, "from to style caption");
      if ("style" in ref) lineStyle(ref.style);
      if ("caption" in ref) markText(ref.caption);
      const keys = [ref.from, ref.to].map(pin => {
        fields(pin, "verseIndex start end");
        const {verseIndex, start, end} = pin;
        check(typeof verseIndex === "number" && Number.isInteger(verseIndex) && verseIndex >= 0 && verseIndex < verses.length);
        const {text, offsets} = verses[verseIndex];
        check(typeof start === "number" && typeof end === "number" && start < end &&
          offsets.has(start) && offsets.has(end) && text.slice(start,end).trim(), "boundary");
        return [verseIndex, start, end];
      });
      const [a,b] = keys;
      check(a[0] !== b[0] || a[1] >= b[2] || b[1] >= a[2], "overlap");
      const key = keys.flat().join("/");
      check(!seen.has(key), "duplicate");
      seen.add(key);
    }
  }
  list(a.links, 0, a.units.length);
  for (const link of a.links) {
    fields(link, "childId parentId arrow anchor style");
    if ("style" in link) lineStyle(link.style);
    if ("arrow" in link) check(["phrase","word","relative"].some(a=>a===link.arrow));
    if ("anchor" in link) {
      fields(link.anchor,"start end");
      check(link.arrow==="word" || link.arrow==="relative");
      check(typeof link.anchor.start==="number" && Number.isInteger(link.anchor.start) &&
        typeof link.anchor.end==="number" && Number.isInteger(link.anchor.end));
    } else check(link.arrow!=="word");
    string(link.childId);
    string(link.parentId);
  }
}

export function parseDocument(text: string): DocumentProject {
  const value = decode(text);
  header(value);
  if (Array.isArray(value.analyses) && value.analyses[0]?.kind==="phrase") {
    validatePhrase(value);
    const a=value.analyses[0];
    if(value.analyses[1])forest(value.analyses[1]);
    for(const unit of a.units){
      if(!("decoration" in unit))continue;
      const body=sliceUnit(value,unit);
      validateDecoration(unit.decoration,body,boundaries(body));
    }
    verifySets(a.units);
    ancestry(a);
    connections(a);
    const checked=new Map<string, {text:string; stops:Set<number>}>();
    for (const link of a.links) {
      if (!link.anchor) continue;
      if (!checked.has(link.parentId)) {
        const target=a.units.find(u=>u.id===link.parentId)!;
        const text=sliceUnit(value,target);
        checked.set(link.parentId,{text,stops:boundaries(text)});
      }
      const {text,stops}=checked.get(link.parentId)!;
      const {start,end}=link.anchor;
      check(start<end && stops.has(start) && stops.has(end) && text.slice(start,end).trim(),"boundary");
    }
    return value;
  }
  validate(value);
  forest(value.analyses[0]);
  return value;
}

export function serializeDocument(project: DocumentProject) {
  const json = JSON.stringify(project);
  parseDocument(json);
  return json;
}
