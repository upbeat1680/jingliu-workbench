import test from "node:test";
import assert from "node:assert/strict";
import {advance,readVersion,snapshot} from "../src/persistence/drafts.ts";
import {createPassage} from "../src/core/editor.ts";
import {paginate,sheets,wrap} from "../src/layout/report.ts";
import {parallelExample,example} from "../src/scripture/example.ts";
import {serializeDocument} from "../src/core/project.ts";

const original=createPassage("未命名","zh","甲乙丙","test");
const initial=snapshot(original,false);
const handle={key:"private"};
const first=advance(undefined,handle,initial).draft;
const second=snapshot({...original,title:"第二稿"},true);
const same={key:first.key,revision:first.revision};
test("local recovery preserves project and the active analysis without filesystem paths",()=>{
  assert.deepEqual(readVersion(initial),original);
  assert.deepEqual(Object.keys(initial).sort(),["json","logic","time"]);
});
test("saving a second version keeps an independent readable predecessor",()=>{
  const outcome=advance(first,same,second);
  assert.equal(outcome.conflict,false);
  assert.notEqual(outcome.draft.revision,first.revision);
  assert.equal(readVersion(outcome.draft.current).title,"第二稿");
  assert.equal(readVersion(outcome.draft.previous).title,"未命名");
  assert.equal(first.previous,undefined);
});
test("an identical snapshot does not consume the previous version",()=>{
  const n=advance(first,same,second).draft;
  assert.equal(advance(n,n,{...second,time:second.time+1000}).draft,n);
});
test("stale writers fork a distinct record without mutating the first writer",()=>{
  const old=JSON.stringify(first);
  const result=advance(first,{key:first.key,revision:"stale"},second);
  assert.ok(result.conflict);assert.notEqual(result.draft.key,first.key);
  assert.equal(result.draft.previous,undefined);assert.equal(JSON.stringify(first),old);
});
test("concurrent deletion cannot be undone by a stale writer",()=>{
  const result=advance(undefined,same,second);
  assert.ok(result.conflict);assert.notEqual(result.draft.key,same.key);
});
test("library labels survive updates but never enter the project file",()=>{
  const r=advance({...first,label:"备课"},same,second);
  assert.equal(r.draft.label,"备课");assert.ok(!r.draft.current.json.includes("备课"));
});
for(const [key,value] of Object.entries({logic:"false",time:Infinity,json:"<wrong>"}))
  test("recovery rejects malformed "+key,()=>assert.throws(()=>readVersion({...initial,[key]:value})));
test("recovery revalidates the project structure before restoring",()=>{
  const bad={...original,analyses:[]};
  assert.throws(()=>readVersion({...initial,json:JSON.stringify(bad)}));
  assert.throws(()=>snapshot(bad,false));
});
test("a new local snapshot cannot exceed the project size limit",()=>{
  assert.throws(()=>snapshot({...original,title:"甲".repeat(26000)},false));
});
const metric=(text,_lang,size)=>Array.from(text).length*size*.75;
const opts={portrait:false,zh:true,logic:true,view:"both",scale:1,notes:true};
test("line breaking retains punctuation and never breaks a grapheme cluster",()=>{
  const seg=new Intl.Segmenter("und",{granularity:"grapheme"});
  for(const s of ["אָכֵן֙ בְּעֵינֵ֣י","ἄνθρωπος", "信心与行为。","🚶🏻‍♂️walk  now"]){
    const lines=wrap(s,2,v=>[...seg.segment(v)].length);
    assert.equal(lines.join(""),s);
    assert.deepEqual(lines.flatMap(l=>[...seg.segment(l)].map(g=>g.segment)),[...seg.segment(s)].map(g=>g.segment));
  }
  assert.ok(!wrap("信心行为。",4,s=>s.length).includes("。"));
});
test("pagination splits oversized rows on line slots and retains complete short rows",()=>{
  assert.deepEqual(paginate([2,3,7,2],5),[{start:0,end:5},{start:5,end:10},{start:10,end:14}]);
  assert.deepEqual(paginate([4,4,1],5),[{start:0,end:4},{start:4,end:9}]);
  assert.throws(()=>paginate([2],0));assert.throws(()=>paginate([-1],2));
});
test("long reports remain ordered with no empty pages or duplicated slices",()=>{
  const p=createPassage("A long passage","en","source text ".repeat(800),"long");
  const all=sheets(p,opts,metric);
  assert.ok(all.length>2);
  assert.equal(all[0].offset,0);
  all.forEach((page,i)=>{
    assert.ok(page.height>0&&page.height+page.top<page.h);
    if(i>0)assert.equal(page.offset,all[i-1].offset+all[i-1].height);
  });
  const text=all.flatMap(page=>page.body.filter(n=>n.kind==="text"&&n.lang==="en"&&n.y>=page.offset&&n.y<page.offset+page.height));
  assert.equal(text.map(n=>n.value).join(""),p.sources[0].verses[0].text);
});
const parallel=(await parallelExample("zh","isa")).project;
for(const portrait of [false,true])for(const view of ["both","bracket","arc"]){
  test("all three texts survive export / "+view+" portrait="+portrait,()=>{
    const old=serializeDocument(parallel);
    const pages=sheets(parallel,{...opts,view,portrait},metric);
    assert.equal(serializeDocument(parallel),old);
    assert.equal(pages[0].w<pages[0].h,portrait);
    assert.ok(pages[0].body.some(n=>n.kind==="path"));
    for(const s of parallel.sources){
      const actual=pages[0].body.filter(n=>n.kind==="text"&&n.lang===s.id).map(x=>x.value).join("");
      assert.equal(actual,s.verses.map(v=>v.text).join(""));
    }
  });
}
test("excluding notes also excludes private summaries and keeps the sources",()=>{
  const p=structuredClone(parallel);p.analyses[1].summary="hidden";
  const groups=p.analyses[1].nodes.filter(n=>n.kind==="group");groups[0].note="hidden2";
  const text=notes=>sheets(p,{...opts,notes},metric).flatMap(page=>page.fixed.filter(n=>n.kind==="text").map(n=>n.value)).join("");
  assert.ok(!text(false).includes("hidden"));assert.ok(text(true).includes("hidden2"));
  assert.ok(text(false).includes("Westminster"));
});
test("phrase print includes dependency paths and a separate reference list",async()=>{
  const p=(await example("zh","phrases")).project;
  const out=sheets(p,{...opts,logic:false},metric);
  assert.ok(out[0].body.some(n=>n.kind==="path"));
  assert.ok(out.flatMap(page=>page.fixed).some(n=>n.kind==="text"&&n.value.includes(" → ")));
});
