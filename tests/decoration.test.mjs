import test from "node:test";
import assert from "node:assert/strict";
import {createPassage,edit,startEditor,travel} from "../src/core/editor.ts";
import {logicalOffset,visualOffset,visualText,visualPin,logicalPin} from "../src/core/decoration.ts";
import {parseDocument,serializeDocument} from "../src/core/project.ts";
import {snapshot,readVersion} from "../src/persistence/drafts.ts";
import {sheets} from "../src/layout/report.ts";
const init=(s="你们得救是本乎恩，",l="zh")=>startEditor(createPassage("Layout",l,s,"demo"));
const set=(e,action)=>edit(e,{type:"decorate",action});
const row=(e,i=0)=>e.project.analyses[0].units[i];
const tab=(e,at)=>set(e,{tool:"tab",at});
const wash=(e,start,end,tone)=>set(e,{tool:"wash",range:{start,end},tone});
function decorated(){
  let e=set(init(),{tool:"heading",text:"本乎恩"});
  e=set(e,{tool:"box"});
  e=set(e,{tool:"gap",delta:1});
  return wash(tab(e,2),2,6,"sun");
}
test("unchanged documents keep the exact previous format",()=>{
  const e=init();
  assert.ok(!serializeDocument(e.project).includes("decoration"));
  const clear=tab(tab(e,2),2);
  assert.deepEqual(row(clear),row(e));
});
test("all five formats persist in projects and drafts without editing the source",()=>{
  const e=decorated();
  assert.deepEqual(e.project.sources,init().project.sources);
  assert.deepEqual(parseDocument(serializeDocument(e.project)),e.project);
  assert.deepEqual(readVersion(snapshot(e.project,false)),e.project);
  assert.deepEqual(travel(travel(e,"undo"),"redo").project,e.project);
});
test("each display pad maps to its original caret without shifting the previous word",()=>{
  const stops=[0,2,5];
  for(let i=0;i<10;i++)assert.equal(logicalOffset(stops,visualOffset(stops,i)),i);
  assert.deepEqual(visualPin(stops,{start:0,end:2}),{start:2,end:4});
  assert.deepEqual(logicalPin(stops,{start:6,end:9}),{start:2,end:5});
  assert.equal(visualText("得救",[0]),"\u2003\u2003得救");
});
test("a split partitions color and box while keeping the heading and gap on the left",()=>{
  const e=edit(decorated(),{type:"split",offset:4});
  assert.equal(row(e).decoration.heading,"本乎恩");
  assert.equal(row(e).decoration.gap,1);
  assert.deepEqual(row(e,1).decoration,{box:true,washes:[{start:0,end:2,tone:"sun"}]});
  assert.deepEqual(row(e).decoration.washes,[{start:2,end:4,tone:"sun"}]);
  const merged=edit({...e,selected:"u1"},{type:"merge"});
  assert.deepEqual(row(merged).decoration.washes[1],{start:4,end:6,tone:"sun"});
  assert.equal(row(merged).decoration.box,true);
});
test("a tab exactly at a break follows the next word",()=>{
  const e=edit(decorated(),{type:"split",offset:2});
  assert.deepEqual(row(e,1).decoration.tabs,[0]);
  assert.ok(!row(e).decoration.tabs);
});
test("recolor and erase preserve the flanking ranges",()=>{
  const e=wash(decorated(),3,5,"iris");
  assert.deepEqual(row(e).decoration.washes.map(w=>w.tone),["sun","iris","sun"]);
  assert.deepEqual(row(wash(e,3,5)).decoration.washes.map(w=>[w.start,w.end]),[[2,3],[5,6]]);
});
test("merging across a heading or whitespace requires removing it first",()=>{
  const e=edit(init(),{type:"split",offset:2});
  for(const a of [{tool:"heading",text:"小标题"},{tool:"gap",delta:1}]){
    const second=set(e,a);
    assert.throws(()=>edit({...second,selected:"u1"},{type:"merge"}),err=>err.code==="conflict");
  }
});
test("invalid decorations and control characters are rejected",()=>{
  for(const d of [{},{raw:"a"},{gap:-1},{gap:5},{box:false},{tabs:[1,1]},{tabs:[100]},
    {heading:"\u202ex"},{heading:"a".repeat(81)},{washes:[{tone:"red",start:0,end:1}]},
    {washes:[{tone:"sky",start:0,end:3},{tone:"rose",start:2,end:4}]}]){
    const e=init();row(e).decoration=d;
    assert.throws(()=>parseDocument(JSON.stringify(e.project)));
  }
});
for(const [lang,text] of [["he","בְּרֵאשִׁית בָּרָא"],["el","ἀρχῇ λόγος"],["zh","𠮷字"]]){
  test(lang+" cannot put formatting inside a grapheme",()=>{
    const e=init(text,lang);
    assert.throws(()=>tab(e,1));
    assert.throws(()=>wash(e,0,1,"sky"));
    const ok=tab(wash(e,0,text.length,"sky"),0);
    assert.deepEqual(parseDocument(serializeDocument(ok.project)).sources,e.project.sources);
  });
}
test("inline format, heading and fill appear in the phrase report only",()=>{
  const e=decorated();
  const render=logic=>sheets(e.project,{logic,scale:1,portrait:false,notes:false,view:"both",zh:true},v=>v.length*16)[0].body;
  const body=render(false);
  assert.ok(body.some(item=>item.value==="本乎恩"));
  assert.ok(body.some(item=>item.fill==="#ffec99"));
  assert.ok(body.some(item=>item.value?.includes("\u2003")));
  assert.ok(!render(true).some(item=>item.fill==="#ffec99"||item.value==="本乎恩"));
});
