import assert from "node:assert/strict";
import test from "node:test";
import {individualArrows,marginForArrows,printArrows} from "../src/layout/individual.ts";
import {example} from "../src/scripture/example.ts";
import {sheets} from "../src/layout/report.ts";
const link=(i,j)=>({childId:String(i),parentId:String(j)});
const rows=(stops,extra=0)=>stops.map((level,i)=>({id:String(i+1),x:90+level*52+extra,mid:30+i*60,top:8+i*60,bottom:52+i*60}));
const sample=rows([0,1,1,2,1,2]);
const links=[link(2,1),link(3,1),link(4,3),link(5,1),link(6,5)];
const route=(r=sample,l=links)=>individualArrows(r,l,75);
test("Ephesians: five paths including three distinct upward tips at the first row",()=>{
  const g=route();
  assert.equal(g.size,5);
  assert.equal(new Set([...g.values()].map(z=>z.tip)).size,5);
  const siblings=["2","3","5"].map(id=>g.get(id));
  assert.deepEqual(siblings.map(s=>s.to),[48,48,48]);
  assert.deepEqual(siblings.map(s=>s.x),[119,105,91]);
  for(const z of siblings)assert.equal(z.x,z.end);
});
test("no common stem even when two siblings use the same custom stroke",()=>{
  const styled=links.map(l=>({...l,style:{weight:"bold",color:"#3064bc"}}));
  assert.deepEqual(route(sample,styled),route());
  assert.deepEqual(route(sample,links.slice().reverse()),route());
});
test("same parent can be above or below the child",()=>{
  const r=rows([1,0,1]);
  const g=route(r,[link(1,2),link(3,2)]);
  assert.ok(g.get("1").to<r[1].mid&&g.get("3").to>r[1].mid);
  assert.ok(g.get("1").tip.endsWith("-8 h 8.4 Z"));
  assert.ok(g.get("3").tip.endsWith(" 8 h 8.4 Z"));
});
test("word anchor and reference remain on measured routes",()=>{
  for(const item of [{anchor:{start:0,end:1}},{arrow:"relative"},{arrow:"word"}]){
    const g=route(sample,[{...link(2,1),...item},link(3,1)]);
    assert.ok(!g.has("2")&&g.has("3"));
  }
});
test("unindented siblings get enough margin, ordinary project does not shift",()=>{
  const stops=[0,0,0,0],l=[link(2,1),link(3,1),link(4,1)];
  const ids=rows(stops).map(r=>r.id);
  const extra=marginForArrows(ids,new Map(ids.map(id=>[id,0])),l);
  assert.equal(extra,33);
  const g=route(rows(stops,extra),l);
  assert.equal(new Set([...g.values()].map(a=>a.x)).size,3);
  assert.ok([...g.values()].every(a=>a.x>=75));
  assert.equal(marginForArrows(sample.map(r=>r.id),new Map(sample.map(r=>[r.id,(r.x-90)/52])),links),0);
});
test("a long, wrapped parent is never crossed by a vertical tip",()=>{
  const r=rows([0,1]);r[0].bottom=64;r[1].mid=114;
  assert.equal(route(r,[link(2,1)]).get("2").to,60);
});
test("a crowded fan keeps all edges and has bounded margin",()=>{
  const stops=[0,...Array(30).fill(1)],r=rows(stops,70);
  const l=r.slice(1).map(s=>link(s.id,1));
  assert.equal(marginForArrows(r.map(e=>e.id),new Map(r.map(e=>[e.id,1])),l),70);
  const g=route(r,l);
  assert.equal(g.size,30);
  assert.equal(new Set([...g.values()].map(a=>a.tip)).size,30);
  for(const z of g.values())assert.ok(z.x>=75&&Number.isFinite(z.to)&&!z.path.includes("NaN"));
});
test("print gutter separates same-parent endpoints without changing project notes",async()=>{
  const p=(await example("zh","print")).project;
  const before=JSON.stringify(p);
  const settings={logic:false,zh:true,notes:true,scale:1,portrait:false,view:"both"};
  const body=sheets(p,settings,s=>s.length*16)[0].body.filter(x=>x.kind==="path");
  assert.equal(body.length,5);
  const ends=body.map(item=>item.d.match(/ V ([\d.]+) H /)[1]);
  assert.equal(new Set(ends).size,5);
  assert.equal(JSON.stringify(p),before);
  const f=printArrows(["1","2","3"],new Map([["1","2"],["3","2"]]),[30,90,150],120,30);
  assert.match(f.get("1"),/ V 86 H /);assert.match(f.get("3"),/ V 94 H /);
});
