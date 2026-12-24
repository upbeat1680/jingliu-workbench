import test from "node:test";
import assert from "node:assert/strict";
import {createPassage,edit,startEditor,travel} from "../src/core/editor.ts";
import {logicOf,logicalEdit,outline,selection} from "../src/core/discourse.ts";
import {parseDocument,serializeDocument} from "../src/core/project.ts";
import {keys,coordinate} from "../src/core/relations.ts";
import {sliceUnit} from "../src/core/phrases.ts";

function fresh(){
  let e=startEditor(createPassage("例","zh","甲乙丙丁戊己","demo"));
  for(let i=0;i<5;i++)e=edit(e,{type:"split",offset:1});
  return startEditor(e.project);
}
const apply=(e,op)=>logicalEdit(e,op).editor;
const group=(e,first=0,last=1)=>apply(e,{type:"group",first,last});
const set=(e,value,main=0,id="g1")=>apply(e,{type:"relation",id,value,main});
const logic=e=>logicOf(e.project);
const node=(e,id="g1")=>outline(logic(e)).nodes.get(id);
const roles=e=>node(e).children.map(c=>c.role);
const round=e=>assert.deepEqual(parseDocument(serializeDocument(e.project)),e.project);

test("viewing a phrase document neither writes an analysis nor copies annotations",()=>{
  const e=edit(fresh(),{type:"mark",field:"memo",text:"注释"});
  assert.equal(logic(e).units.length,6);
  assert.equal(logic(e).units.at(-1).marks,undefined);
  assert.equal(e.project.analyses.length,1);
  assert.equal(apply(e,{type:"summary",text:""}),e);
});
test("logic grouping carries through the original marks and text",()=>{
  const e=edit(fresh(),{type:"mark",field:"memo",text:"注释"});
  const n=group(e);
  assert.equal(n.project.analyses[0],e.project.analyses[0]);
  assert.equal(n.project.sources,e.project.sources);
  assert.deepEqual(roles(n),["unassigned","unassigned"]);
  round(n);
});
test("allow a historic custom phrase ID without creating duplicate analysis IDs",()=>{
  const e=fresh(); e.project.analyses[0].id="logic";
  const n=group(e);
  assert.notEqual(logic(n).id,"logic");round(n);
});
test("nest whole groups, preserving inner relations when removing the outer one",()=>{
  const e=set(group(fresh()),"contrast",1);
  const n=group(group(e,2,4),0,4);
  assert.deepEqual(node(n,"g3").children.map(c=>c.nodeId),["g1","g2"]);
  const u=apply(n,{type:"ungroup",id:"g3"});
  assert.deepEqual(logic(u).roots,["g1","g2","u6"]);
  assert.deepEqual(node(u),node(e));round(u);
});
test("partial groups, repeated groups, invalid endpoints fail atomically",()=>{
  const e=group(fresh(),1,3);
  const before=JSON.stringify(e);
  for(const [x,y] of [[0,2],[1,3],[2,4],[1,1],[-1,1],[1,6],[1,3.5],[5,3]])
    assert.throws(()=>group(e,x,y));
  assert.equal(JSON.stringify(e),before);
});
test("a coordinate set permits regrouping consecutive inner members",()=>{
  const e=group(set(group(fresh(),0,4),"series"),1,2);
  assert.deepEqual(roles(e),Array(4).fill("peer"));
  assert.equal(node(e).children[1].nodeId,"g2");
  assert.deepEqual(selection(logic(e),0,2).items,["u1","g2"]);round(e);
});
test("a parent requiring fixed arity cannot be deformed by ungroup",()=>{
  const e=set(group(group(fresh()),0,2),"ground",0,"g2");
  assert.throws(()=>apply(e,{type:"ungroup",id:"g1"}));
  round(apply(set(e,null,0,"g2"),{type:"ungroup",id:"g1"}));
});
test("flipping the main proposition and clearing a relation never changes order",()=>{
  const e=set(group(fresh()),"purpose");
  assert.deepEqual(roles(e),["nucleus","dependent"]);
  assert.deepEqual(roles(set(e,"purpose",1)),["dependent","nucleus"]);
  assert.deepEqual(roles(set(e,null)),["unassigned","unassigned"]);
  assert.throws(()=>set(e,"purpose",2));
  assert.deepEqual(logic(e).roots,["g1","u3","u4","u5","u6"]);
});
test("three-part shared ground keeps its center dependent",()=>{
  const e=set(group(fresh(),0,2),"bilateral");
  assert.deepEqual(roles(e),["nucleus","dependent","nucleus"]);
  assert.throws(()=>group(e,0,1));round(e);
});
for(const k of keys)test("relation cardinality and round trip / "+k,()=>{
  for(const count of [2,3,4]){
    const e=group(fresh(),0,count-1);
    if(coordinate(k)||count===(k==="bilateral"?3:2))round(set(e,k));
    else assert.throws(()=>set(e,k));
  }
});
test("logic cuts persist separately from later phrase cuts, undo and redo",()=>{
  const original=group(fresh());
  const changed=edit({...original,selected:"u3"},{type:"merge"});
  assert.equal(changed.project.analyses[0].units.length,5);
  assert.deepEqual(logic(changed),logic(original));
  assert.equal(travel(changed,"undo").project,original.project);
  assert.equal(travel(travel(changed,"undo"),"redo").project,changed.project);round(changed);
});
test("grouping inside a split keeps the old main role; join restores the tree",()=>{
  const e=set(group(edit({...fresh(),selected:"u1"},{type:"merge"})),"purpose");
  const n=apply(e,{type:"divide",id:"u1",offset:1});
  assert.equal(node(n).children[0].nodeId,"g2");
  assert.deepEqual(roles(n),roles(e));
  assert.equal(node(n,"g2").relationId,null);
  const merged=apply(n,{type:"join",id:"u1"});
  assert.deepEqual(logic(merged),logic(e));round(merged);
});
test("join rejects a crossed group, a labeled pair and a pair with a note",()=>{
  const e=group(fresh(),1,2);
  const join=(x,id)=>apply(x,{type:"join",id});
  assert.throws(()=>join(e,"u1"));
  assert.throws(()=>join(set(e,"series"),"u2"));
  assert.throws(()=>join(apply(e,{type:"note",id:"g1",text:"保留"}),"u2"));
  round(join(e,"u2"));
});
test("Hebrew and Greek cuts respect grapheme boundaries",()=>{
  for(const [lang,text] of [["he","אֲנִי הֹלֵךְ"],["el","ἄνθρωπος θεοῦ"]]){
    const e=startEditor(createPassage("Test",lang,text,"test"));
    const divide=offset=>apply(e,{type:"divide",id:"u1",offset});
    assert.throws(()=>divide(1));
    const next=divide(text.indexOf(" "));
    assert.equal(logic(next).units.map(u=>sliceUnit(next.project,u)).join(""),text);
    round(next);
  }
});
test("group notes, summary, undo and divergent history",()=>{
  const e=apply(group(fresh()),{type:"note",id:"g1",text:"甲\n乙"});
  const n=apply(e,{type:"summary",text:"概要"});
  assert.equal(logic(n).summary,"概要");assert.equal(node(n).note,"甲\n乙");round(n);
  const prev=travel(n,"undo");
  assert.equal(logic(prev).summary,undefined);
  assert.equal(set(prev,"ground").future.length,0);
  assert.throws(()=>apply(n,{type:"summary",text:"文".repeat(2001)}));
});
for(const [name,mutate] of Object.entries({
  "cycle":(a,g)=>{g.children[0].nodeId=g.id;},
  "duplicate leaf":(a,g)=>{g.children[0].nodeId="u2";},
  "unknown role":(a,g)=>{g.children[0].role="bogus";},
  "two main roles":(a,g)=>{g.children[1].role="nucleus";},
  "invalid group relation":(a,g)=>{g.relationId="unknown";},
  "disconnected nodes":a=>{a.roots.shift();},
  "reversed order":a=>{a.roots.reverse();},
  "duplicate node id":a=>{a.nodes[1].id="u1";},
  "missing reference":a=>{a.roots[0]="g100";},
  "missing text":a=>{a.units[1].spans[0].start++;},
  "unknown property":a=>{a.extra=true;},
  "wrong source":a=>{a.baseSourceId="he";}
}))test("reject imported logic / "+name,()=>{
  const e=set(group(fresh()),"purpose");
  mutate(logic(e),node(e));
  assert.throws(()=>parseDocument(JSON.stringify(e.project)));
});
