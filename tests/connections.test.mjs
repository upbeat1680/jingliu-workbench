import test from "node:test";
import assert from "node:assert/strict";
import { createPassage, startEditor, edit, travel } from "../src/core/editor.ts";
import { parseDocument, serializeDocument } from "../src/core/project.ts";
import { connections, locate, toSource } from "../src/core/connections.ts";
import { wordCurve } from "../src/layout/wordCurve.ts";
import { fromVerses } from "../src/core/scripture.ts";

const initial=(text="得救得救因此得救",lang="zh")=>startEditor(createPassage("练习",lang,text,"test"));
const pin=(start,end,verseIndex=0)=>({verseIndex,start,end});
const pair=(e,from=pin(4,6),to=pin(2,4))=>edit(e,{type:"reference",edge:{from,to}});
const analysis=e=>e.project.analyses[0];
const round=e=>parseDocument(serializeDocument(e.project));
const two=()=>edit(initial(),{type:"split",offset:4});
const move=(e,delta,ids=["u1","u2"])=>edit(e,{type:"move",ids,delta});
const indents=e=>analysis(e).units.map(u=>u.indent);
test("independent word edge leaves the existing tree intact and addresses the second occurrence",()=>{
  const a=edit(two(),{type:"attach",parent:"u1"});
  const b=pair(a);
  assert.deepEqual(analysis(b).links,analysis(a).links);
  assert.deepEqual(connections(round(b).analyses[0]),[{index:0,from:{id:"u2",start:0,end:2},to:{id:"u1",start:2,end:4}}]);
  assert.deepEqual(travel(b,"undo").project,a.project);
  assert.deepEqual(travel(travel(b,"undo"),"redo").project,b.project);
});
test("several references and independent removal, including on one line",()=>{
  const a=pair(initial());
  const b=pair(a,pin(4,6),pin(6,8));
  const c=edit(b,{type:"removeReference",index:1});
  assert.deepEqual(analysis(c),analysis(a));
  assert.deepEqual(travel(c,"undo").project,b.project);
  assert.equal("references" in analysis(edit(c,{type:"removeReference",index:0})),false);
  assert.throws(()=>edit(c,{type:"removeReference",index:-1}));
});
test("both endpoints survive split and merge on either side",()=>{
  const a=pair(initial());
  const b=edit(a,{type:"split",offset:2});
  const c=edit(b,{type:"split",offset:2});
  const d=edit(c,{type:"split",offset:2});
  assert.deepEqual(connections(analysis(d))[0],{index:0,from:{id:"u3",start:0,end:2},to:{id:"u2",start:0,end:2}});
  const merged=edit({...d,selected:"u2"},{type:"merge"});
  assert.deepEqual(round(merged).analyses[0].references,analysis(a).references);
  assert.equal(connections(analysis(merged))[0].from.start,2);
});
for (const offset of [3,5]) test("split inside pin rejected atomically at "+offset,()=>{
  const e=pair(initial()),before=JSON.stringify(e);
  assert.throws(()=>edit(e,{type:"split",offset}),{code:"pin"});
  assert.equal(JSON.stringify(e),before);
});
test("duplicate or overlapping endpoints rejected independently of direction",()=>{
  const e=pair(initial());
  assert.throws(()=>pair(e),{code:"duplicate"});
  assert.throws(()=>pair(e,pin(2,4),pin(3,5)),{code:"overlap"});
  assert.throws(()=>pair(e,pin(4,5),pin(4,5)),{code:"overlap"});
});
test("invalid index, truncated pins and unrecognized properties fail on open",()=>{
  for (const invalid of [null,{},pin(0,1,-1),pin(0,1,1),pin(-1,1),pin(3,3),pin(2,22),pin(1.5,2),{...pin(0,1),x:0}]) {
    const e=pair(initial());analysis(e).references[0].from=invalid;
    assert.throws(()=>parseDocument(JSON.stringify(e.project)));
  }
});
for (const [lang,word] of [["he","אֲנִי"],["el","α\u0313\u0301νθρωπος"],["zh","𠀀"]])test("graphemes at both ends "+lang,()=>{
  const e=initial(word+" "+word,lang);
  const full=pin(0,word.length),last=pin(word.length+1,word.length*2+1);
  assert.deepEqual(analysis(pair(e,full,last)).references,[{from:full,to:last}]);
  assert.throws(()=>pair(e,pin(0,1),last),{code:"boundary"});
  assert.throws(()=>pair(e,last,pin(0,1)),{code:"boundary"});
});
test("synthetic gaps are never saved as word offsets",()=>{
  const source={id:"en",direction:"ltr",editionId:"engwebp",editionVersion:"1",credit:"fixture",
    verses:["one","two"].map((text,i)=>({text,ref:{book:"EPH",chapter:2,verse:i+1}}))};
  const e=edit(startEditor(fromVerses("x",source,"p")),{type:"merge"});
  const u=analysis(e).units[0];
  assert.deepEqual(toSource(u,{start:4,end:7},1),pin(0,3,1));
  assert.throws(()=>toSource(u,{start:2,end:6},1),{code:"pin"});
  assert.deepEqual(locate([u],pin(0,3,1),1),{id:u.id,start:4,end:7});
  const split=edit(pair(e,pin(0,3),pin(0,3,1)),{type:"split",offset:3});
  assert.equal(connections(analysis(split))[0].to.start,0);
});
test("move clamps at both bounds as one group and preserves hierarchy",()=>{
  const a=edit(two(),{type:"indent"}),b=move(a,40),c=move(b,-80);
  assert.deepEqual(indents(b),[31,32]);
  assert.deepEqual(indents(c),[0,1]);
  assert.deepEqual(round(c).analyses[0].links,analysis(a).links);
  assert.equal(move(c,-1),c);
  assert.equal(travel(b,"undo").project,a.project);
  assert.equal(travel(travel(b,"undo"),"redo").project,b.project);
});
test("move rejects unknown, repeated and unrelated rows",()=>{
  for(const ids of [["u1","u3"],["u2","u2"],["u1"],[]])assert.throws(()=>move(two(),1,ids),{code:"reference"});
});
test("legacy green line never acquires a fabricated start word",()=>{
  const e=edit(two(),{type:"connect",parent:"u1",arrow:"relative",anchor:{start:0,end:2}});
  assert.deepEqual(round(e),e.project);
  assert.equal(connections(analysis(e)).length,0);
  assert.equal(analysis(pair(e)).links[0].arrow,"relative");
});
test("routing ends at measured text with correct direction",()=>{
  const a={x:118,top:10,bottom:30},b={x:161,top:102,bottom:122};
  assert.match(wordCurve(a,b,40,false).tip,/^M 161 99 /);
  assert.match(wordCurve(b,a,40,true).tip,/^M 118 33 /);
  assert.match(wordCurve(a,{...a,x:202},40,true).tip,/^M 202 7 /);
});
