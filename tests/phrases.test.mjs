import test from "node:test";
import assert from "node:assert/strict";
import { createPassage, startEditor, edit, travel, sourceOffset } from "../src/core/editor.ts";
import { ancestry, sliceUnit, boundaries, maxText, maxUnits } from "../src/core/phrases.ts";
import { parseProject, parseDocument, serializeDocument, maxBytes } from "../src/core/project.ts";
import { sample } from "../src/core/samples.ts";
import { workshop } from "./fixture.mjs";

const start = (s, lang="zh") => startEditor(createPassage("研读",lang,s,"test"));
const split = (e,offset) => edit(e,{type:"split",offset});
const select = (e,selected) => ({...e,selected});
const attach = (e,parent) => edit(e,{type:"attach",parent});
const a = e => e.project.analyses[0];
const rejoin = e => a(e).units.map(u=>sliceUnit(e.project,u)).join("");
const cycle = p => parseDocument(serializeDocument(p));
test("v1 samples including aligned 20 rows remain unchanged",()=>{
  for(const p of [sample("he"),sample("el"),workshop()]) assert.deepEqual(cycle(p),p);
  assert.throws(()=>parseProject(serializeDocument(start("甲乙").project)));
  assert.throws(()=>parseDocument(JSON.stringify({...sample("he"),sources:[sample("he").sources[0]]})));
});
for(const [lang,text,safe] of [
  ["zh","甲𠀀乙",[1,3]],["he","א\u05b8\u0591נִי",[3,5]],
  ["el","α\u0313\u0301β",[3]],["en","x👩‍💻y",[1,6]],
  ["zh","甲\r\n乙",[1,3]],["zh"," 甲 乙 ",[2,3]],
]) test(lang+" exact split and merge "+JSON.stringify(text),()=>{
  const e=start(text,lang);
  for(let pos=0;pos<=text.length;pos++){
    if(!safe.includes(pos)){assert.throws(()=>split(e,pos),{code:"boundary"});continue}
    const s=split(e,pos);
    assert.equal(s.selected,"u2");
    assert.equal(rejoin(s),text);
    assert.deepEqual(cycle(s.project),s.project);
    const m=edit(select(s,"u1"),{type:"merge"});
    assert.equal(rejoin(m),text);assert.equal(m.selected,"u1");
    assert.deepEqual(a(m),a(e));
    assert.deepEqual(travel(s,"undo").project,e.project);
    assert.deepEqual(travel(travel(s,"undo"),"redo").project,s.project);
  }
});
test("textarea offsets map CRLF and preserve surrogate pairs",()=>{
  assert.equal(sourceOffset("甲\r\n乙",2),3);assert.equal(sourceOffset("𠀀甲",2),2);
  assert.throws(()=>sourceOffset("A",3));
});
const three = () => split(split(start("甲乙丙"),1),1);
test("indent under previous sibling, outdent and explicit forward attachment",()=>{
  let e=edit(select(three(),"u2"),{type:"indent"});
  e=edit(select(e,"u3"),{type:"indent"});
  assert.equal(ancestry(a(e)).parents.get("u3"),"u1");
  e=edit(e,{type:"indent"});
  assert.equal(ancestry(a(e)).depths.get("u3"),2);
  e=edit(e,{type:"outdent"});assert.equal(ancestry(a(e)).parents.get("u3"),"u1");
  e=attach(e,null);e=attach(select(e,"u1"),"u3");
  assert.deepEqual(cycle(e.project),e.project);
  const old=JSON.stringify(e);
  assert.throws(()=>attach(select(e,"u3"),"u2"),{code:"tree"});
  assert.throws(()=>edit(e,{type:"merge"}),{code:"linked"});
  assert.equal(JSON.stringify(e),old);
});
test("no inferred links, no silently deleted dependent",()=>{
  const e=attach(select(three(),"u1"),"u2");
  assert.throws(()=>edit(e,{type:"merge"}),{code:"linked"});
  const s=split(attach(split(start("甲乙丙"),1),"u1"),1);
  assert.deepEqual(a(s).links,[{childId:"u2",parentId:"u1"}]);
  assert.deepEqual(travel(s,"undo").project.analyses[0].links,a(s).links);
});
test("history truncates on a branch, preserves failed operations and is bounded",()=>{
  let e=travel(three(),"undo");
  assert.throws(()=>split(e,0));assert.equal(e.future.length,1);
  for(let i=0;i<112;i++)e=attach(e,i%2?null:"u1");
  assert.equal(e.past.length,100);assert.equal(e.future.length,0);assert.equal(travel(e,"redo"),e);
});
for(const [tag,mutate] of Object.entries({
  gap: a=>a.units[1].spans[0].start++,overlap:a=>a.units[1].spans[0].start--,
  missing:a=>a.units.pop(),duplicate:a=>a.units[1].id="u1",dangling:a=>a.links.push({childId:"u2",parentId:"u9"}),
  double:a=>a.links=["u2","u3"].map(parentId=>({childId:"u1",parentId})),
  cycle:a=>a.links=[{childId:"u2",parentId:"u1"},{childId:"u1",parentId:"u2"}],
  unknown:a=>a.extra=1,extra:a=>a.units[0].note="discard me",alignment:a=>a.alignments.push({}),
  invalid:a=>a.units[0].spans[0].sourceId="el",fraction:a=>a.units[0].spans[0].end=0.5,
  malformed:(a,p)=>p.sources[0].verses[0].text="\ud800乙丙",
  version:(a,p)=>p.schemaVersion=2,direction:(a,p)=>p.sources[0].direction="rtl"
}))test("reject "+tag+" in phrase JSON",()=>{
 const e=three();mutate(a(e),e.project);assert.throws(()=>parseDocument(JSON.stringify(e.project)));
});
test("bound text by UTF-16 length, JSON by UTF-8 bytes and rows independently",()=>{
 assert.throws(()=>start(" \t"));assert.throws(()=>start("甲".repeat(maxText+1)),{code:"limit"});
 assert.throws(()=>parseDocument(" ".repeat(maxBytes+1)),{code:"size"});
 const full=start("𠀀"+"甲".repeat(maxText-2));
 assert.deepEqual(cycle(full.project),full.project);
 let e=start("𠀀"+"甲".repeat(maxUnits+1));
 for(let i=0;i<maxUnits-1;i++)e=split(e,i===0?2:1);
 assert.throws(()=>split(e,1),{code:"limit"});
 assert.deepEqual(cycle(e.project),e.project);
});
test("500 seeded operations preserve exact original and validated snapshots",()=>{
 const text="אב אֲנִי α\u0313\u0301甲 𠀀 乙\r\n丙丁👩‍💻";
 let e=start(text,"he"),seed=7;
 const rnd=n=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)%n);
 for(let i=0;i<500;i++){
   const rows=a(e).units,idx=rnd(rows.length),unit=rows[idx];
   e=select(e,unit.id);
   const s=sliceUnit(e.project,unit);
   const pts=[...boundaries(s)].filter(p=>s.slice(0,p).trim()&&s.slice(p).trim());
   switch(rnd(5)){
    case 0: if(pts.length)e=split(e,pts[rnd(pts.length)]);break;
    case 1: if(idx+1<rows.length)e=edit(e,{type:"merge"});break;
    case 2:e=travel(e,"undo");break;
    case 3:e=travel(e,"redo");break;
    default:assert.deepEqual(cycle(e.project),e.project);
   }
   assert.equal(rejoin(e),text);
 }
});
