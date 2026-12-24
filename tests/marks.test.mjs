import test from "node:test";
import assert from "node:assert/strict";
import {createPassage, edit, startEditor, travel} from "../src/core/editor.ts";
import {parseDocument, serializeDocument, maxBytes} from "../src/core/project.ts";
import {sliceUnit} from "../src/core/phrases.ts";
const doc=()=>edit(startEditor(createPassage("标注","zh","甲乙丙丁戊己","d")),{type:"split",offset:3});
const get=e=>e.project.analyses[0];
const mark=(e,field,text)=>edit(e,{type:"mark",field,text});
const at=(e,n)=>({...e,selected:"u"+n});
const style={color:"#2379CA",pattern:"dot",weight:"bold"};
const line=(e,target="parent",s=style)=>edit(e,{type:"line",target,style:s});
const link=()=>edit(doc(),{type:"connect",parent:"u1",arrow:"word",anchor:{start:0,end:1}});
const edge={from:{verseIndex:0,start:4,end:5},to:{verseIndex:0,start:1,end:2}};
const both=()=>edit(link(),{type:"reference",edge});
const reopen=e=>parseDocument(serializeDocument(e.project));
test("single row custom categories, relationship and multiline Unicode notes survive reopening",()=>{
  let e=doc();
  const memo="אֲנִי\nἀγάπη\n比较这两句。";
  for(const [k,v] of Object.entries({category:"并列",relation:"详述",memo}))e=mark(e,k,v);
  assert.deepEqual(get(e).units[1].marks,{category:"并列",relation:"详述",memo});
  assert.deepEqual(reopen(e),e.project);
  assert.equal(get(e).links.length,0);
  assert.equal(get(e).units.map(u=>sliceUnit(e.project,u)).join(""),"甲乙丙丁戊己");
  assert.deepEqual(travel(travel(e,"undo"),"redo").project,e.project);
});
test("removing last annotation restores old optional shape",()=>{
  const e=doc();
  assert.deepEqual(get(mark(mark(e,"relation","因果"),"relation","")),get(e));
});
test("classifying selected rows is one operation and leaves notes alone",()=>{
  const before=mark(link(),"memo","观察");
  const after=edit(before,{type:"classify",ids:["u1","u2"],text:"短语"});
  assert.deepEqual(get(after).units.map(u=>u.marks),[{category:"短语"},{memo:"观察",category:"短语"}]);
  assert.deepEqual(travel(after,"undo").project,before.project);
  assert.deepEqual(get(after).links,get(before).links);
  assert.throws(()=>edit(before,{type:"classify",ids:["u1","x","u2"],text:"错误"}));
});
test("when splitting, keep the interpretation only on the original left unit",()=>{
  const e=mark(doc(),"relation","目的");
  const b=edit(e,{type:"split",offset:1});
  assert.equal(get(b).units[1].marks.relation,"目的");
  assert.equal(get(b).units[2].marks,undefined);
  assert.deepEqual(travel(b,"undo").project,e.project);
});
test("merge preserves both notes and noncontradictory labels",()=>{
  let e=mark(mark(doc(),"relation","解释"),"memo","后");
  e=mark(mark(at(e,1),"category","分句"),"memo","前");
  const b=edit(e,{type:"merge"});
  assert.deepEqual(get(b).units[0].marks,{memo:"前\n后",category:"分句",relation:"解释"});
  assert.deepEqual(reopen(b),b.project);
  assert.deepEqual(travel(b,"undo").project,e.project);
});
for(const field of ["relation","category","memo"])test("merge refuses to lose "+field,()=>{
  const e=mark(at(mark(doc(),field,field==="memo"?"乙".repeat(2000):"乙"),1),field,"甲");
  const original=JSON.stringify(e);
  assert.throws(()=>edit(e,{type:"merge"}),{code:"conflict"});
  assert.equal(JSON.stringify(e),original);
});
test("two arrow types have independent presentation and captions",()=>{
  const e=both();
  const a=edit(line(line(e),0,{pattern:"dash"}),{type:"caption",index:0,text:"先行词"});
  assert.deepEqual(get(a).links[0],{...get(e).links[0],style});
  assert.deepEqual(get(a).references[0],{...edge,style:{pattern:"dash"},caption:"先行词"});
  assert.deepEqual(reopen(a),a.project);
  const b=line(a,"parent",{});
  assert.deepEqual(get(b).links,get(e).links);
  assert.deepEqual(get(b).references,get(a).references);
  assert.deepEqual(travel(b,"undo").project,a.project);
});
test("styles survive arrow redraw but deletion removes the style with its link",()=>{
  const e=line(link());
  const b=edit(e,{type:"connect",parent:"u1",arrow:"phrase"});
  assert.deepEqual(get(b).links[0].style,style);
  const c=edit(b,{type:"attach",parent:null});
  assert.deepEqual(get(c).links,[]);
  assert.equal(get(edit(c,{type:"indent"})).links[0].style,undefined);
});
test("edits to missing arrows are rejected",()=>{
  assert.throws(()=>line(doc()),{code:"reference"});
  assert.throws(()=>line(both(),2),{code:"reference"});
  assert.throws(()=>edit(both(),{type:"caption",index:-1,text:"x"}));
});
for(const [k,value] of Object.entries({url:{color:"url(test)"},short:{color:"#ABC"},invalid:{weight:4},extra:{size:"x"},empty:{},unknown:{pattern:"solid"}}))test("reject imported arrow style "+k,()=>{
  for(const location of ["links","references"]){
    const e=both();
    get(e)[location][0].style=value;
    assert.throws(()=>parseDocument(JSON.stringify(e.project)));
  }
});
test("reject malformed marks and excessively long captions",()=>{
  for(const marks of [{note:"x"},{relation:28},{category:"x".repeat(33)},{memo:"a".repeat(2001)},{memo:"\uD800"},{relation:"\n"},{}]){
    const e=doc();get(e).units[0].marks=marks;
    assert.throws(()=>parseDocument(JSON.stringify(e.project)));
  }
  assert.throws(()=>edit(both(),{type:"caption",index:0,text:"a".repeat(33)}));
});
test("size failure cannot change prior notes or history",()=>{
  const p=createPassage("test","zh","字".repeat(200),"size");
  p.analyses[0].units=Array.from({length:200},(_,i)=>({
    id:"u"+(i+1),spans:[{sourceId:"zh",verseIndex:0,start:i,end:i+1}]
  }));
  // Keep the first unit empty and fill later notes to within 8 bytes of the cap.
  let left=maxBytes-Buffer.byteLength(JSON.stringify(p))-8;
  const overhead=Buffer.byteLength(',"marks":{"memo":""}');
  for(const u of p.analyses[0].units.slice(1)){
    if(left<=overhead+2)break;
    const n=Math.min(2000,Math.floor((left-overhead)/3));
    u.marks={memo:"字".repeat(n)};
    left-=overhead+3*n;
  }
  const e=startEditor(p);
  assert.ok(Buffer.byteLength(serializeDocument(p))>maxBytes-100);
  assert.throws(()=>mark(e,"memo","字".repeat(2000)),{code:"size"});
  assert.equal(e.past.length,0);
  assert.equal(get(e).units[0].marks,undefined);
  assert.deepEqual(reopen(e),e.project);
});
test("new reference is isolated from subsequent edits to the input object",()=>{
  const input=structuredClone(edge);
  const e=edit(link(),{type:"reference",edge:input});
  input.from.start=900;
  input.style={color:"not a valid color"};
  assert.deepEqual(reopen(e).analyses[0].references,[edge]);
});
