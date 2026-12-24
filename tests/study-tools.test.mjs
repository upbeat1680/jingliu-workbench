import test from "node:test";
import assert from "node:assert/strict";
import {example} from "../src/scripture/example.ts";
import {createPassage,edit,startEditor,travel} from "../src/core/editor.ts";
import {parseDocument,serializeDocument} from "../src/core/project.ts";
import {snapshot,readVersion} from "../src/persistence/drafts.ts";
import {sheets} from "../src/layout/report.ts";

const analysis=e=>e.project.analyses[0];
const units=e=>analysis(e).units;
const init=(text="甲乙丙丁戊己",lang="zh")=>startEditor(createPassage("Example",lang,text,"demo"));
const demo=await example("zh","study");
const ids=units(demo).map(u=>u.id);
const pair=ids.slice(2,4);
const bundle=(e,ids=pair)=>edit(e,{type:"bundle",ids});
const tint=(e,ids,tone)=>edit(e,{type:"tint",ids,tone});
const hide=(e,ids,hide=true)=>edit(e,{type:"visibility",ids,hide});
const line=(e,start,end)=>edit(e,{type:"decorate",action:{tool:"underline",range:{start,end}}});
const plain=()=>edit(init(),{type:"split",offset:3});
const first=e=>units(e)[0].decoration;
const under=e=>first(e)?.underlines;
const render=e=>sheets(e.project,{logic:false,scale:1,portrait:false,notes:true,view:"both",zh:true},v=>v.length*12)[0].body;

test("group, tint, underline and visibility persist without changing sources or dependencies",()=>{
  const e=hide(tint(bundle(line(demo,3,6)),pair,"iris"),pair);
  assert.deepEqual(e.project.sources,demo.project.sources);
  for(const k of ["links","references"])assert.deepEqual(analysis(e)[k],analysis(demo)[k]);
  assert.ok(!pair.includes(e.selected));
  assert.deepEqual(parseDocument(serializeDocument(e.project)),e.project);
  assert.deepEqual(readVersion(snapshot(e.project,false)),e.project);
  assert.deepEqual(travel(travel(e,"undo"),"redo").project,e.project);
  assert.equal(units(demo)[2].decoration,undefined);
});
test("showing everything recovers the same annotations even if every line was hidden",()=>{
  assert.deepEqual(analysis(hide(hide(demo,ids),ids,false)),analysis(demo));
});
test("group numbers stay stable and removing the group keeps its tint",()=>{
  const second=ids.slice(4);
  const e=edit(bundle(tint(bundle(demo),pair,"leaf"),second),{type:"unbundle",group:1});
  assert.deepEqual(units(e)[2].decoration,{tint:"leaf"});
  assert.equal(units(e)[5].decoration.group,2);
  assert.equal(units(bundle(e))[2].decoration.group,1);
});
test("non-contiguous, overlapping and duplicate groups fail before commit",()=>{
  for(const value of [[ids[1]], [ids[0],ids[2]], [ids[2],ids[2]], [ids[2],"unknown"]])
    assert.throws(()=>bundle(demo,value));
  assert.throws(()=>bundle(bundle(demo),ids.slice(3,5)));
});
test("project import rejects singleton groups and reused group numbers with gaps",()=>{
  for(const indexes of [[0],[1,2,4,5]]){
    const project=structuredClone(demo.project);
    for(const i of indexes)project.analyses[0].units[i].decoration={group:1};
    assert.throws(()=>parseDocument(JSON.stringify(project)));
  }
});
test("project import rejects malformed styles, ranges and flags",()=>{
  for(const d of [{hidden:false},{hidden:1},{group:0},{group:1.1},{tint:"blue"},{tint:["sky"]},
    {underlines:[{start:0,end:2},{start:1,end:3}]},{underlines:[{start:2,end:8}]},{underlines:[]}]){
    const e=init();units(e)[0].decoration=d;
    assert.throws(()=>parseDocument(JSON.stringify(e.project)));
  }
});
test("underline a range and toggle a subset without touching other characters",()=>{
  const e=line(line(init(),0,5),1,3);
  assert.deepEqual(under(e),[{start:0,end:1},{start:3,end:5}]);
  assert.deepEqual(under(line(e,1,3)),[{start:0,end:5}]);
  assert.equal(first(line(line(e,1,3),0,5)),undefined);
});
for(const [lang,text] of [["zh","𠮷字"],["he","בְּרֵאשִׁית"],["el","ἀρχῇ"]]){
  test(lang+" underlines respect full grapheme clusters",()=>{
    assert.throws(()=>line(init(text,lang),0,1));
    assert.deepEqual(under(line(init(text,lang),0,text.length)),[{start:0,end:text.length}]);
  });
}
test("splitting a colored member keeps group and both parts of the underline",()=>{
  const original=bundle(plain(),["u1","u2"]);
  const e=edit(line(tint(original,["u2"],"leaf"),0,3),{type:"split",offset:1});
  assert.deepEqual(units(e).map(u=>u.decoration.group),[1,1,1]);
  assert.deepEqual(units(e).slice(1).map(u=>u.decoration.underlines[0].end),[1,2]);
  assert.equal(units(e)[2].decoration.tint,"leaf");
});
test("merging the last two members dissolves the group",()=>{
  const e=edit({...bundle(plain(),["u1","u2"]),selected:"u1"},{type:"merge"});
  assert.equal(first(e),undefined);
});
test("merging across hidden lines, color conflicts or group boundaries is refused",()=>{
  const e=plain();
  for(const doc of [hide(e,["u2"]),tint(tint(e,["u1"],"sun"),["u2"],"leaf"),
    bundle(edit(e,{type:"split",offset:1}),["u2","u3"])]){
    assert.throws(()=>edit({...doc,selected:"u1"},{type:"merge"}));
  }
});
test("moving and reversing word arrows preserves styling and leaves links alone",()=>{
  const e=edit(demo,{type:"reverse",index:0});
  const r=analysis(demo).references[0];
  assert.deepEqual(analysis(e).references[0],{...r,to:r.from,from:r.to});
  const pin={verseIndex:1,start:0,end:1};
  const next=edit(e,{type:"redirect",index:0,side:"to",pin});
  assert.deepEqual(analysis(next).references[0].to,pin);
  assert.deepEqual(analysis(next).links,analysis(demo).links);
  assert.throws(()=>edit(next,{type:"redirect",index:0,side:"from",pin}));
  assert.throws(()=>edit(next,{type:"reverse",index:7}));
});
test("phrase export retains colors and underlines and skips hidden text and incident arrows",()=>{
  const e=tint(bundle(line(demo,3,6)),pair,"sky");
  const body=render(e);
  assert.ok(body.some(x=>x.fill==="#3064bc"));
  assert.ok(body.some(x=>x.fill==="#bfe6ff"));
  assert.ok(body.some(x=>x.value?.includes("G1")));
  const folded=render(hide(e,pair));
  assert.ok(folded.some(x=>x.value==="〔已隐藏〕"));
  assert.ok(!folded.some(x=>x.value?.includes("这并不是")||x.value?.includes("神所赐")||x.value?.includes("这 → 得救")));
  assert.ok(!folded.some(x=>x.fill==="#3064bc"||x.fill==="#bfe6ff"));
});
test("rejoining the parts of one underline allows it to be removed in a single edit",()=>{
  const e=edit(line(init(),1,5),{type:"split",offset:3});
  const join=edit({...e,selected:"u1"},{type:"merge"});
  assert.deepEqual(under(join),[{start:1,end:5}]);
  assert.deepEqual(under(e),[{start:1,end:3}]);
  assert.equal(first(line(join,1,5)),undefined);
});
