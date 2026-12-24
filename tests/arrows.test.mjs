import test from "node:test";
import assert from "node:assert/strict";
import {createPassage,startEditor,edit,travel} from "../src/core/editor.ts";
import {parseDocument,serializeDocument} from "../src/core/project.ts";
import {wordRuns} from "../src/core/words.ts";
import {ancestry,sliceUnit} from "../src/core/phrases.ts";

const doc=()=>edit(startEditor(createPassage("中文","zh","我信这话。附属短语","test")),{type:"split",offset:5});
const a=e=>e.project.analyses[0];
const reopen=e=>parseDocument(serializeDocument(e.project));
const connect=(e,arrow="word",anchor={start:2,end:4})=>edit(e,{type:"connect",parent:"u1",arrow,anchor});

test("independent layout stops do not assign a parent",()=>{
  const e=edit(doc(),{type:"position",at:3});
  assert.equal(a(e).units[1].indent,3);
  assert.equal(a(e).links.length,0);
  const before=reopen(e);
  const pointed=connect(e);
  assert.equal(ancestry(a(pointed)).depths.get("u2"),1);
  assert.equal(a(pointed).units[1].indent,3);
  assert.deepEqual(reopen(travel(pointed,"undo")),before);
  assert.deepEqual(reopen(travel(travel(pointed,"undo"),"redo")),pointed.project);
  const cleared=edit(pointed,{type:"connect",parent:null,arrow:"phrase"});
  assert.equal(a(cleared).units[1].indent,3);
  assert.equal(a(cleared).links.length,0);
});
test("word target follows the right unit after a split and undo",()=>{
  const e=connect(doc());
  const s=edit({...e,selected:"u1"},{type:"split",offset:2});
  assert.deepEqual(a(s).links[0],{childId:"u2",parentId:"u3",arrow:"word",anchor:{start:0,end:2}});
  assert.equal(sliceUnit(s.project,a(s).units[1]).slice(0,2),"这话");
  assert.deepEqual(reopen(s),s.project);
  assert.deepEqual(travel(s,"undo").project,e.project);
});
test("splitting through a pinned word is rejected without changing history",()=>{
  const e=connect(doc(),"relative");
  const before=JSON.stringify(e);
  assert.throws(()=>edit({...e,selected:"u1"},{type:"split",offset:3}),{code:"pin"});
  assert.equal(JSON.stringify(e),before);
});
test("arrows cannot introduce cycles",()=>{
  const e=connect(doc());
  assert.throws(()=>edit({...e,selected:"u1"},{type:"connect",parent:"u2",arrow:"phrase"}),{code:"tree"});
});
test("Hebrew and Greek word targets preserve every combining mark",()=>{
  for(const [lang,word] of [["he","אֲנִי"],["el","α\u0313\u0301νθρωπος"]]){
    const text=word+" β";
    assert.equal(wordRuns(text,lang)[0].text,word);
    const e=edit(startEditor(createPassage("test",lang,text,"id")),{type:"split",offset:word.length});
    const pointed=connect(e,"word",{start:0,end:word.length});
    assert.deepEqual(reopen(pointed),pointed.project);
    assert.throws(()=>connect(e,"word",{start:0,end:1}),{code:"boundary"});
  }
});
for(const at of [-1,1.2,33,NaN])test("reject stop "+at,()=>{
  assert.throws(()=>edit(doc(),{type:"position",at}));
});
for(const [start,end] of [[-1,2],[2,2],[3,1],[2,7],[1.5,3]])test("reject pin "+start+" to "+end,()=>{
  assert.throws(()=>connect(doc(),"word",{start,end}));
});
test("unsupported arrow metadata rejected",()=>{
  const e=connect(doc());
  a(e).links[0].arrow="unsupported";
  assert.throws(()=>reopen(e));
});
