import test from "node:test";
import assert from "node:assert/strict";
import {createPassage,edit,startEditor,travel} from "../src/core/editor.ts";
import {parseDocument,serializeDocument} from "../src/core/project.ts";
import {penRange} from "../src/core/pen.ts";
import {penLane} from "../src/layout/penLanes.ts";
import {logicalPin,visualText} from "../src/core/decoration.ts";
import {example} from "../src/scripture/example.ts";

const begin=(s="你们得救是本乎恩，",lang="zh")=>startEditor(createPassage("Notes",lang,s,"pen"));
const paint=(e,pen,start,end)=>edit(e,{type:"decorate",action:{tool:"pen",pen,range:{start,end}}});
const data=e=>e.project.analyses[0].units[0].decoration;
test("the pen joins adjacent marks without losing earlier undo states",()=>{
 const first=paint(begin(),"sun",2,4);
 const next=paint(first,"sun",4,6);
 assert.deepEqual(data(next).washes,[{start:2,end:6,tone:"sun"}]);
 assert.deepEqual(data(first).washes,[{start:2,end:4,tone:"sun"}]);
 assert.equal(paint(next,"sun",2,6),next);
});
test("a stroke may bridge two highlights of one color",()=>{
 const e=paint(paint(paint(begin(),"sky",0,1),"sky",4,6),"sky",1,4);
 assert.deepEqual(data(e).washes,[{start:0,end:6,tone:"sky"}]);
});
test("repeat underline stays on, unlike a word menu toggle",()=>{
 const e=paint(begin(),"line",0,4);
 assert.equal(paint(e,"line",2,3),e);
 assert.deepEqual(data(paint(e,"line",4,7)).underlines,[{start:0,end:7}]);
});
test("one eraser stroke through both layers is one undo transaction",()=>{
 const e=paint(paint(begin(),"iris",0,6),"line",1,7);
 const erased=paint(e,"clear",3,5);
 assert.deepEqual(data(erased).underlines,[{start:1,end:3},{start:5,end:7}]);
 assert.deepEqual(data(erased).washes,[{start:0,end:3,tone:"iris"},{start:5,end:6,tone:"iris"}]);
 assert.deepEqual(travel(erased,"undo").project,e.project);
 assert.deepEqual(travel(travel(erased,"undo"),"redo").project,erased.project);
});
test("a fully erased decoration does not leave new project fields",()=>{
 const e=paint(paint(begin(),"rose",1,4),"clear",0,8);
 assert.ok(!serializeDocument(e.project).includes("decoration"));
});
test("recoloring a portion preserves both surroundings and the underline",()=>{
 const e=paint(paint(paint(begin(),"line",0,6),"sky",0,6),"rose",2,4);
 assert.deepEqual(data(e).washes.map(w=>w.tone),["sky","rose","sky"]);
 assert.deepEqual(data(e).underlines,[{start:0,end:6}]);
});
test("marking across a layout tab uses source offsets only",()=>{
 const initial=edit(begin(),{type:"decorate",action:{tool:"tab",at:4}});
 assert.equal(visualText("得救",[0]).length,4);
 const {start,end}=logicalPin([4],{start:2,end:8});
 const e=paint(initial,"leaf",start,end);
 assert.deepEqual(data(e).washes,[{start:2,end:6,tone:"leaf"}]);
 assert.deepEqual(data(paint(e,"clear",0,8)),{tabs:[4]});
});
for(const [lang,text,n] of [["he","בְּרֵאשִׁית",3],["el","ἀρχῇ",2],["zh","𠮷字",2]]){
 test(lang+" partial glyph selections always preserve combining marks",()=>{
   const e=begin(text,lang);
   const painted=paint(e,"sky",1,2);
   assert.deepEqual(data(painted).washes,[{start:0,end:n,tone:"sky"}]);
   assert.deepEqual(parseDocument(serializeDocument(painted.project)).sources,e.project.sources);
   assert.equal(data(paint(painted,"clear",0,1)),undefined);
 });
}
test("trim margins, ignore whitespace and invalid positions",()=>{
 assert.deepEqual(penRange("  α  ",{start:0,end:5}),{start:2,end:3});
 for(const [start,end] of [[0,2],[2,2],[4,3],[1,6],[-1,3],[1,2.5]])assert.equal(penRange("  α  ",{start,end}),undefined);
});
test("pen drawing leaves grammar, word arrows and groups intact",async()=>{
 const e=await example("zh","pen-links");
 const a=e.project.analyses[0];
 const ids=a.units.slice(2,4).map(u=>u.id);
 const group=edit(e,{type:"bundle",ids});
 const next=paint(paint(group,"sky",3,6),"clear",3,6);
 assert.deepEqual(next.project.analyses,group.project.analyses);
});
test("overlapping long references use separate lanes, touching spans can reuse",()=>{
 const lanes=[{lo:0,hi:3,x:48},{lo:0,hi:2,x:37}];
 assert.equal(penLane(1,5,8,48,lanes),26);
 assert.equal(penLane(3,6,8,48,lanes),48);
});
test("cluttered margins use a clear gap inside the visible span",()=>{
 const lanes=[20,30,50].map(x=>({x,lo:0,hi:5}));
 assert.equal(penLane(1,3,20,50,lanes),40);
 assert.equal(penLane(1,3,20,18,lanes),18);
});
