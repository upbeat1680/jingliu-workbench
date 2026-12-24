import test from "node:test";
import assert from "node:assert/strict";
import {parseDocument,serializeDocument} from "../src/core/project.ts";
import {fromVerses} from "../src/core/scripture.ts";
import {startEditor,travel} from "../src/core/editor.ts";
import {logicalEdit} from "../src/core/discourse.ts";
import {alignedText} from "../src/core/parallel.ts";
import {sourceFor,readBook,parallelSource} from "../src/scripture/library.ts";
import {parallelExample,logicExample} from "../src/scripture/example.ts";

const run=(e,op)=>logicalEdit(e,op).editor;
const parallel=(e,source)=>run(e,{type:"addColumn",source});
const cells=e=>e.project.analyses[1].alignments;
const round=e=>assert.deepEqual(parseDocument(serializeDocument(e.project)),e.project);
const src=(lang,vs)=>sourceFor(lang,vs.map(([verse,text,part])=>({
  text,ref:{book:"ISA",chapter:49,verse,...(part?{part}:{} )}
})));
const base=src("zh",[[4,"甲乙"],[5,"丙丁"],[6,"戊己"]]);
const hebrew=src("he",[[4,"אֲנִי ב"],[5,"ג ד"],[6,"ה ו"]]);
const english=src("en",[[4,"Alpha beta"],[5,"Gamma delta"],[6,"Epsilon"]]);
const start=()=>startEditor(fromVerses("例",base,"test"));
const ready=()=>parallel(start(),hebrew);
const paired=()=>parallel(ready(),english);
const divide=e=>run(e,{type:"divide",id:"u1",offset:1});
const split=(e,offset,after=1)=>run(e,{type:"splitCell",lang:"he",unit:"u1",offset,after});
const join=e=>run(e,{type:"joinCells",lang:"he",unit:"u1"});
const confirmed=e=>run(e,{type:"confirmCell",lang:"he",unit:"u1",confirmed:true});

test("Isaiah demo has six aligned rows and retains every text byte",async()=>{
  const e=await parallelExample("zh","demo");
  assert.equal(cells(e).length,12);
  assert.equal(e.past.length,0);
  for(const s of e.project.sources.slice(1)){
    const col=cells(e).filter(c=>c.targetSourceId===s.id);
    assert.ok(col.every(c=>c.confirmed&&c.unitIds.length===1));
    assert.equal(col.map(c=>alignedText(s,c.spans)).join(""),s.verses.map(v=>v.text).join(""));
  }
  round(e);
});
test("published M2 logic and phrase notes survive adding two editions",async()=>{
  const e=await logicExample("en","demo");
  const a=await parallelSource(e.project.sources[0],"el");
  const b=await parallelSource(e.project.sources[0],"en");
  const n=parallel(parallel(e,a),b);
  assert.deepEqual(n.project.analyses[0],e.project.analyses[0]);
  assert.deepEqual(n.project.analyses[1].nodes,e.project.analyses[1].nodes);
  assert.deepEqual(cells(n).map(c=>c.unitIds.length),[4,2,4,2]);
  assert.ok(cells(n).every(c=>!c.confirmed));round(n);
});
test("lookup tracks selected cross chapter span",async()=>{
  const book=await readBook("zh","ROM");
  const s=sourceFor("zh",[book[8].at(-1),...book[9].slice(0,2)]);
  const target=await parallelSource(s,"el");
  assert.deepEqual(target.verses.map(v=>v.ref),s.verses.map(v=>v.ref));
  round(parallel(startEditor(fromVerses("Test",s,"demo")),target));
});
test("joined translation verse spans both base rows",()=>{
  const n=parallel(start(),src("en",[[4,"joined","–5"],[6,"last"]]));
  assert.deepEqual(cells(n).map(c=>c.unitIds),[["u1","u2"],["u3"]]);round(n);
});
test("a joined base verse keeps multiple target verses together",()=>{
  const s=src("zh",[[4,"合节","–5"],[6,"末节"]]);
  const n=parallel(startEditor(fromVerses("例",s,"test")),english);
  assert.equal(alignedText(english,cells(n)[0].spans),"Alpha beta Gamma delta");round(n);
});
test("missing target verse creates a visible unconfirmed empty cell",()=>{
  const n=parallel(start(),src("en",[[4,"A"],[6,"B"]]));
  assert.deepEqual(cells(n)[1].spans,[]);round(n);
});
test("pre-existing clause cuts keep original translated verse uncut",()=>{
  const e=parallel(divide(start()),hebrew);
  assert.equal(cells(e)[0].unitIds.length,2);
  assert.equal(alignedText(hebrew,cells(e)[0].spans),hebrew.verses[0].text);
});
test("only cells touching a new split lose confirmation",()=>{
  const e=confirmed(run(paired(),{type:"confirmCell",lang:"he",unit:"u2",confirmed:true}));
  const n=divide(e);
  assert.equal(cells(n)[0].confirmed,false);
  assert.equal(cells(n)[1].confirmed,true);
  assert.equal(cells(n)[3].unitIds.length,2);
  assert.ok(cells(e)[0].confirmed);
  assert.deepEqual(travel(n,"undo").project,e.project);round(n);
});
test("Hebrew vowel cannot be detached; valid boundary is reversible",()=>{
  const e=divide(paired());
  assert.throws(()=>split(e,1));
  const n=split(e,"אֲנִי".length);
  assert.equal(alignedText(hebrew,cells(n)[1].spans)," ב");
  assert.deepEqual(cells(join(n)),cells(e));round(n);
});
test("blank above or below keeps complete text",()=>{
  const e=divide(ready());
  for(const [offset,blank] of [[0,0],[hebrew.verses[0].text.length,1]]){
    const n=split(e,offset);
    assert.deepEqual(cells(n)[blank].spans,[]);
    assert.deepEqual(cells(join(n)),cells(e));round(n);
  }
});
test("a manual boundary can cross a verse and still be lossless",()=>{
  const n=split(join(ready()),hebrew.verses[0].text.length+2);
  assert.equal(cells(n)[0].spans.length,2);
  assert.equal(cells(n)[1].spans[0].start,1);round(n);
});
test("multiple rows can be split at any interior row boundary",()=>{
  const e=join(join(ready()));
  assert.throws(()=>split(e,0,0));
  assert.throws(()=>split(e,0,3));
  assert.deepEqual(cells(split(e,0,2))[0].unitIds,["u1","u2"]);
});
test("base merge updates each language independently and retains text",()=>{
  const e=join(paired());
  const n=run(e,{type:"join",id:"u1"});
  assert.deepEqual(cells(n).map(c=>c.unitIds),[["u1"],["u3"],["u1"],["u3"]]);
  assert.equal(alignedText(english,cells(n)[2].spans),"Alpha beta Gamma delta");round(n);
});
test("remove one edition without altering the other and undo",()=>{
  const e=paired(),n=run(e,{type:"removeColumn",lang:"he"});
  assert.deepEqual(cells(n),cells(e).slice(3));
  assert.deepEqual(travel(n,"undo").project,e.project);
  assert.throws(()=>run(e,{type:"removeColumn",lang:"zh"}));
  assert.throws(()=>parallel(e,english));round(n);
});
test("reject a column join across a language boundary",()=>{
  assert.throws(()=>run(paired(),{type:"joinCells",lang:"he",unit:"u3"}));
});
for(const [label,mutate] of Object.entries({
  "missing column":(p,a)=>a.pop(),
  "duplicated mapping":(p,a)=>a.push(a[0]),
  "missing unit":(p,a)=>a[0].unitIds=[],
  "bad confirmation":(p,a)=>a[0].confirmed="yes",
  "overlap":(p,a)=>a[1].unitIds[0]="u1",
  "missing translation text":(p,a)=>a[0].spans=[],
  "malformed span":(p,a)=>a[0].spans[0].start=1,
  "unrecognized field":(p,a)=>a[0].isAligned=1,
  "cross-source span":(p,a)=>a[0].spans[0].sourceId="en",
  "wrong book":p=>p.sources[1].verses.forEach(v=>v.ref.book="GEN"),
  "wrong chapter":p=>p.sources[1].verses.forEach(v=>v.ref.chapter=48),
  "wrong direction":p=>p.sources[1].direction="ltr",
  "duplicate source":p=>p.sources[1]=p.sources[0],
  "no logic analysis":p=>p.analyses.pop()
}))test("reject imported parallel data / "+label,()=>{
  const p=structuredClone(paired().project);
  mutate(p,p.analyses[1].alignments);
  assert.throws(()=>parseDocument(JSON.stringify(p)));
});
test("base merge across a blank upper cell preserves the whole verse",()=>{
  const n=run(split(divide(paired()),0),{type:"join",id:"u1"});
  assert.deepEqual(cells(n),cells(paired()));round(n);
});
test("empty adjacent rows can be joined then divided again",()=>{
  const three=join(join(ready()));
  const blank=split(three,0,2);
  const n=split(blank,0);
  assert.deepEqual(cells(n).slice(0,2).map(c=>c.spans),[[],[]]);
  assert.deepEqual(cells(join(n)),cells(blank));round(n);
});
