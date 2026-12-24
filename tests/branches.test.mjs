import assert from "node:assert/strict";
import test from "node:test";
import {branches} from "../src/layout/branches.ts";

const row=(n,x)=>({id:String(n),x,mid:30+65*(n-1)});
const link=(i,p)=>({childId:String(i),parentId:String(p)});
const demo=[row(1,90),row(2,142),row(3,142),row(4,194),row(5,142),row(6,194)];
const links=[link(2,1),link(3,1),link(4,3),link(5,1),link(6,5)];

test("three sibling arms share one parent head, nested arrows stay distinct",()=>{
  const paths=branches(demo,links,"4");
  assert.equal(paths.size,5);
  assert.equal([...paths.values()].filter(p=>p.tip).length,3);
  assert.equal(paths.get("2").dot.x,90);
  assert.equal(paths.get("3").dot.x,90);
  assert.equal(paths.get("5").dot,undefined);
  assert.match(paths.get("4").tip,/^M 142 172 /);
});
test("current-to-root path lights only the needed portion of each trunk",()=>{
  const g=branches(demo,links,"4");
  assert.deepEqual(["2","3","4","5","6"].map(k=>g.get(k).lit),[true,true,true,false,false]);
  assert.deepEqual(["2","3","4","5","6"].map(k=>g.get(k).active),[false,true,true,false,false]);
});
test("selection at root lights immediate children but no grandchildren",()=>{
  const g=branches(demo,links,"1");
  assert.deepEqual(["2","3","4","5","6"].map(k=>g.get(k).active),[true,true,false,true,false]);
});
test("word pins stay on the measured-word renderer",()=>{
  for(const data of [{anchor:{start:1,end:3}},{arrow:"word"},{arrow:"relative"}]){
    const g=branches(demo,[{...link(2,1),...data},link(3,1)],"3");
    assert.ok(!g.has("2")&&g.has("3"));
  }
});
test("different line colors, weights or patterns retain individual routes",()=>{
  for(const style of [{color:"#234567"},{weight:"bold"},{pattern:"dash"}]){
    assert.equal(branches(demo,[{...link(2,1),style},link(3,1)],"3").size,0);
    assert.equal(branches(demo,[{...link(2,1),style},{...link(3,1),style}],"3").size,2);
  }
});
test("an obstructed gutter and flat indent revert without hiding links",()=>{
  const rows=[row(1,90),row(2,90),row(3,140)];
  assert.equal(branches(rows,[link(3,1)],"3").size,0);
  assert.equal(branches(rows,[link(2,1)],"1").size,0);
});
test("both directions may reach a single parent in a narrow gutter",()=>{
  const g=branches([row(1,121),row(2,90),row(3,121)],[link(1,2),link(3,2)],"2");
  assert.match(g.get("1").tip,/^M 90 83 /);
  assert.match(g.get("3").tip,/^M 90 107 /);
});
test("route order is independent of link creation and the layout is read only",()=>{
  const original=JSON.stringify([demo,links]);
  assert.deepEqual(branches(demo,links,"6"),branches(demo,links.slice().reverse(),"6"));
  assert.equal(JSON.stringify([demo,links]),original);
});
