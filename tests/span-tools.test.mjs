import test from "node:test";
import assert from "node:assert/strict";
import {example} from "../src/scripture/example.ts";
import {edit,startEditor,travel,createPassage} from "../src/core/editor.ts";
import {parseDocument,serializeDocument} from "../src/core/project.ts";
import {strokes,stepPin} from "../src/core/spanTools.ts";
import {readingCuts} from "../src/layout/readingCuts.ts";
const demo=await example("zh","cross");
const a=e=>e.project.analyses[0];
const ids=a(demo).units.map(u=>u.id);
const edge=(n,start)=>({id:ids[n],start,end:start+1});
const mark=(e,pen="sky",start=edge(0,2),end=edge(2,3))=>edit(e,{type:"stroke",pen,start,end});
test("one continuous gesture maps into first, middle and last ranges",()=>{
 const pins=strokes(demo.project,edge(0,2),edge(2,3));
 assert.deepEqual(pins.map(p=>[p.start,p.end]),[[2,9],[0,5],[0,4]]);
 assert.deepEqual(pins,strokes(demo.project,edge(2,3),edge(0,2)));
});
test("one undo rolls back the whole stroke, redo and save are lossless",()=>{
 const e=mark(demo);
 const undo=travel(e,"undo");
 assert.deepEqual(undo.project,demo.project);
 assert.deepEqual(travel(undo,"redo").project,e.project);
 assert.deepEqual(parseDocument(serializeDocument(e.project)),e.project);
 assert.deepEqual(a(e).links,a(demo).links);
 assert.deepEqual(a(e).references,a(demo).references);
 assert.deepEqual(e.project.sources,demo.project.sources);
});
test("repeat stroke is a no-op and an eraser clears both layers",()=>{
 const e=mark(demo);
 assert.equal(mark(e),e);
 assert.deepEqual(a(mark(mark(e,"line"),"clear")),a(demo));
});
test("hidden intermediate phrases stay untouched, hidden endpoints fail",()=>{
 const hidden=edit(demo,{type:"visibility",ids:[ids[1]],hide:true});
 const e=mark(hidden);
 assert.deepEqual(a(e).units[1],a(hidden).units[1]);
 assert.throws(()=>mark(e,"rose",edge(1,0)));
});
test("unknown or malformed positions cannot modify a project",()=>{
 assert.throws(()=>mark(demo,"sky",edge(0,50)));
 assert.throws(()=>mark(demo,"leaf",edge(99,0)));
 assert.throws(()=>mark(demo,"leaf",edge(0,-1)));
});
test("cross-line strokes use complete Hebrew graphemes",()=>{
 const original=startEditor(createPassage("RTL","he","בְּרֵאשִׁית בָּרָא","hebrew"));
 const e=edit(original,{type:"split",offset:12});
 const result=mark(e,"line",{id:"u1",start:1,end:2},{id:"u2",start:0,end:1});
 const [first,last]=a(result).units;
 assert.equal(first.decoration.underlines[0].start,0);
 assert.equal(last.decoration.underlines[0].end,3);
 assert.deepEqual(result.project.sources,original.project.sources);
});
test("an arrow can move a single character without changing the span length",()=>{
 const to=stepPin(demo.project,0,"to",1);
 assert.deepEqual(to,{verseIndex:0,start:3,end:5});
 const moved=edit(demo,{type:"redirect",index:0,side:"to",pin:to});
 assert.deepEqual(stepPin(moved.project,0,"to",-1),a(demo).references[0].to);
 assert.deepEqual(a(moved).references[0].style,a(demo).references[0].style);
 assert.equal(stepPin(demo.project,0,"from",-1),undefined);
});
test("English adjustment skips punctuation and stops at the other endpoint",()=>{
 const initial=startEditor(createPassage("Words","en","First, next word.","words"));
 const e=edit(initial,{type:"reference",edge:{from:{verseIndex:0,start:0,end:5},to:{verseIndex:0,start:12,end:16}}});
 const pin=stepPin(e.project,0,"from",1);
 assert.deepEqual(pin,{verseIndex:0,start:7,end:11});
 const next=edit(e,{type:"redirect",index:0,side:"from",pin});
 assert.equal(stepPin(next.project,0,"from",1),undefined);
});
test("reading pages prefer whole groups to splitting the last row",()=>{
 const blocks=[{top:0,bottom:90},{top:90,bottom:130,group:"2"},{top:130,bottom:195,group:"2"}];
 assert.deepEqual(readingCuts(blocks,195,145),[{top:0,end:90},{top:90,end:195}]);
});
test("single tall row cuts at its measured line gaps",()=>{
 assert.deepEqual(readingCuts([{top:0,bottom:210,lines:[40,80,115,160,196]}],210,100),
   [{top:0,end:80},{top:80,end:160},{top:160,end:210}]);
});
test("pages have no empty trailing sheet, missing range or duplicate band",()=>{
 for(let h=100;h<300;h+=7){
  const pages=readingCuts(Array.from({length:40},(_,i)=>({top:i*50,bottom:(i+1)*50})),2000,h);
  let pos=0;
  for(const p of pages){
    assert.equal(p.top,pos);assert.ok(p.end>p.top&&p.end-p.top<=h);pos=p.end;
  }
  assert.equal(pos,2000);
 }
});
