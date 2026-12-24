import test from "node:test";
import assert from "node:assert/strict";
import {fold,lookupRows,correspondingRow} from "../src/core/locate.ts";
import {logicExample,parallelExample} from "../src/scripture/example.ts";
import {routes} from "../src/layout/lanes.ts";
import {fromVerses} from "../src/core/scripture.ts";
import {sourceFor} from "../src/scripture/library.ts";

const demo=(await parallelExample("zh","demo")).project;
const a=demo.analyses[1],names=["49:4a","49:4b","49:5a","49:5b","49:6a","49:6b"];
const hits=(query,columns=demo.sources.slice(1))=>lookupRows(demo,a.units,query,names,a,columns);

test("locate by visible row number and bounds",()=>{
  assert.equal(hits("#1")[0].row,0);assert.equal(hits("6")[0].row,5);
  for(const q of ["0","#0","#7","  ","#-1","ー"])assert.deepEqual(hits(q),[]);
});
test("a verse search can target all clauses or a single suffix",()=>{
  assert.deepEqual(hits("49：4").map(h=>h.row),[0,1]);
  assert.equal(hits("49:6B")[0].row,5);
  assert.equal(hits("49:6c").length,0);
});
test("search across visible editions ignores Hebrew vowel signs and cantillation",()=>{
  const before=JSON.stringify(demo);
  assert.deepEqual(hits("אכן"),[{row:1,label:"49:4b",lang:"he"}]);
  assert.deepEqual(hits("אכן",[]),[]);
  assert.equal(JSON.stringify(demo),before);
});
test("English comparisons ignore case and spaces",()=>{
  assert.equal(hits("THE   lord")[0].lang,"en");
  assert.equal(hits("earth")[0].row,5);
});
test("Greek searches handle breathing marks, decomposed accents and final sigma",()=>{
  assert.equal(fold("ἄνθρωπος"),fold("ΑΝΘΡΩΠΟΣ"));
  assert.equal(fold("ἄνθρωπος"),fold("ἄνθρωπος"));
  assert.equal(fold("אֲנִי"),"אני");
});
test("joined reference locates either verse without duplicating the row",()=>{
  const src=sourceFor("zh",[{ref:{book:"GEN",chapter:24,verse:29,part:"–30"},text:"合节"}]);
  const p=fromVerses("例",src,"example");
  for(const q of ["24:29","24:30"])assert.equal(lookupRows(p,p.analyses[0].units,q,["24:29–30"]).length,1);
});
test("mode switches locate source offsets, even after different cuts",()=>{
  const b=demo.analyses[0].units;
  assert.equal(correspondingRow(a.units[5],b),2);
  assert.equal(correspondingRow(b[2],a.units),4);
  for(const u of a.units)assert.equal(a.units[correspondingRow(u,a.units)].id,u.id);
});
test("matching examples do not need any translated columns",async()=>{
  const p=(await logicExample("zh","example")).project;
  assert.equal(lookupRows(p,p.analyses[1].units,"得救",names)[0].row,0);
});
const edge=(row,target=0,maxX=125,pin=false)=>({row,target,id:"r"+row,parent:"r"+target,maxX,pin});
test("overlapping routes reserve distinct tracks and keep tip order",()=>{
  const edges=[edge(1),edge(2),edge(3)];
  const map=routes(edges,80);
  const values=[...map.values()].sort((a,b)=>a.x-b.x);
  assert.equal(new Set(values.map(v=>v.x)).size,3);
  assert.deepEqual(values.map(v=>v.offset),[0,11,22]);
  assert.deepEqual(routes(edges.reverse(),80),map);
});
test("disjoint runs reuse the same lane",()=>{
  const result=routes([edge(1),edge(3,2)],80);
  assert.equal(result.get("r1").x,result.get("r3").x);
});
test("pins stay precise when neighboring phrases share a target",()=>{
  const r=routes([edge(1),edge(2),edge(3,0,125,true)],80);
  assert.equal(r.get("r3").offset,0);
});
test("opposite approaches do not shift one another",()=>{
  const r=routes([edge(1,2),edge(3,2)],80);
  assert.ok([...r.values()].every(v=>v.offset===0));
});
test("densely connected diagrams keep tracks within the margin",()=>{
  const result=routes(Array.from({length:30},(_,i)=>edge(i+1)),104);
  assert.ok([...result.values()].every(v=>v.x>=104&&v.x<=125&&v.offset<=66));
});
