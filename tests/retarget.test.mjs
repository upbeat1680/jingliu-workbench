import assert from "node:assert/strict";
import test from "node:test";
import {canPoint,anchors,previewGroup} from "../src/core/retarget.ts";
import {example} from "../src/scripture/example.ts";
import {logicOf,logicalEdit} from "../src/core/discourse.ts";
import {edit,travel} from "../src/core/editor.ts";
import {parseDocument,serializeDocument} from "../src/core/project.ts";
import {boundaries} from "../src/core/phrases.ts";
import {defaults,validatePreferences} from "../src/preferences/preferences.ts";
const e=await example("zh","geometry");
const a=e.project.analyses[0];
const ids=a.units.map(u=>u.id);
test("drop validation rejects self, parent cycles and stale targets",()=>{
  assert.ok(canPoint(a,ids[3],ids[0]));
  assert.ok(canPoint(a,ids[1],ids[5]));
  for(const [i,j] of [[2,3],[0,5],[0,0],[1,1],[3,7]])assert.equal(canPoint(a,ids[i],ids[j]),false);
});
test("retargets preserve manual style, restore through undo and survive a file round trip",()=>{
  const first=edit(e,{type:"connect",parent:ids[0],arrow:"word",anchor:{start:2,end:4}});
  const next=parseDocument(serializeDocument(first.project));
  assert.deepEqual(first.project,next);
  const link=x=>x.analyses[0].links.find(l=>l.childId===ids[3]);
  assert.deepEqual(link(next).style,link(e.project).style);
  assert.deepEqual(link(next).anchor,{start:2,end:4});
  assert.deepEqual(travel(first,"undo").project,e.project);
  const second=edit(first,{type:"connect",parent:ids[2],arrow:"phrase"});
  assert.equal(link(second.project).anchor,undefined);
  assert.deepEqual(travel(second,"undo").project,first.project);
});
for(const [lang,text] of [["zh","你们得救是本乎恩，"],["he","בְּרֵאשִׁית בָּרָא"],["el","Ἐν ἀρχῇ"],["en","by grace"]]){
  test(lang+" word hits avoid punctuation and never split a grapheme",()=>{
    const valid=boundaries(text),hits=anchors(text,lang);
    assert.ok(hits.length>=2);
    assert.ok(hits.every(({start,end})=>valid.has(start)&&valid.has(end)&&/\p{L}/u.test(text.slice(start,end))));
  });
}
test("indent width is a validated display preference separate from projects",()=>{
  for(const w of [24,52,68,84])assert.equal(validatePreferences({...defaults,indentWidth:w}).indentWidth,w);
  for(const w of [0,15,61,90,"52",null,undefined])assert.equal(validatePreferences({...defaults,indentWidth:w}).indentWidth,0);
  assert.ok(!serializeDocument(e.project).includes("indentWidth"));
});
test("preview examines reversed ranges without constructing groups",()=>{
  const logic=logicOf(e.project);
  const original=JSON.stringify(logic);
  assert.deepEqual(previewGroup(logic,2,0),{first:0,last:2,status:"ready",count:3});
  assert.equal(previewGroup(logic,0,0),undefined);
  assert.equal(previewGroup(logic,0,22),undefined);
  assert.equal(JSON.stringify(logic),original);
});
test("preview distinguishes a complete group from a partial crossing",()=>{
  const logic=logicOf(logicalEdit(e,{type:"group",first:0,last:1}).editor.project);
  assert.equal(previewGroup(logic,1,0).status,"existing");
  assert.equal(previewGroup(logic,1,2).status,"blocked");
  assert.deepEqual(previewGroup(logic,3,0),{first:0,last:3,status:"ready",count:3});
});
