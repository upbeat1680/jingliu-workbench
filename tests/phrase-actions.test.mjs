import assert from "node:assert/strict";
import test from "node:test";
import {createPassage,edit,startEditor,travel} from "../src/core/editor.ts";
import {actionRuns} from "../src/core/words.ts";
import {boundaries,sliceUnit} from "../src/core/phrases.ts";
import {example} from "../src/scripture/example.ts";
import {parseDocument,serializeDocument} from "../src/core/project.ts";

for(const [lang,text,word] of [["zh","得救，𠮷","救"],["en","by grace","grace"],
  ["he","בְּרֵאשִׁית בָּרָא","בָּרָא"],["el","Ἐν ἀρχῇ","ἀρχῇ"]]){
  test(lang+" direct break uses the source start of the word and keeps all graphemes",()=>{
    const runs=actionRuns(text,lang),valid=boundaries(text);
    assert.ok(runs.every(r=>valid.has(r.start)&&valid.has(r.end)&&r.text.trim()&&text.slice(r.start,r.end)===r.text));
    const offset=runs.find(r=>r.text===word).start;
    const first=startEditor(createPassage("Passage",lang,text,"quick"));
    const result=edit(first,{type:"split",offset});
    const [a,b]=result.project.analyses[0].units.map(u=>sliceUnit(result.project,u));
    assert.equal(a+b,text);
    assert.ok(b.startsWith(word));
    const merged=edit({...result,selected:"u1"},{type:"merge"});
    assert.equal(sliceUnit(merged.project,merged.project.analyses[0].units[0]),text);
    assert.deepEqual(travel(merged,"undo").project,result.project);
  });
}
test("punctuation can start a new line but cannot originate a word reference",()=>{
  const hits=actionRuns("你， \r\n我","zh");
  assert.deepEqual(hits.map(r=>r.word),[true,false,true]);
  assert.equal(hits[2].start,5);
});
const e=await example("zh","direct");
const a=e.project.analyses[0],ids=a.units.map(u=>u.id);
const ink={color:"#c04245",pattern:"dot",weight:"bold"};
test("drawing with a copied style is one undo step and leaves other arrows unchanged",()=>{
  const entry={...e,selected:ids[3]};
  const next=edit(entry,{type:"connect",parent:ids[0],arrow:"phrase"},ink);
  const links=next.project.analyses[0].links;
  assert.deepEqual(links.find(l=>l.childId===ids[3]).style,ink);
  assert.deepEqual(links.filter(l=>l.childId!==ids[3]),a.links.filter(l=>l.childId!==ids[3]));
  assert.equal(next.past.length,entry.past.length+1);
  assert.deepEqual(travel(next,"undo").project,e.project);
  assert.deepEqual(parseDocument(serializeDocument(next.project)),next.project);
});
test("word arrow inherits the brush independently from structural links",()=>{
  const edge={from:{verseIndex:0,start:0,end:1},to:{verseIndex:0,start:4,end:5}};
  const next=edit(e,{type:"reference",edge},ink);
  const result=next.project.analyses[0];
  assert.deepEqual(result.references.at(-1),{...edge,style:ink});
  assert.deepEqual(result.links,a.links);
  assert.deepEqual(travel(next,"undo").project,e.project);
});
test("merge up refuses loss of an attached phrase",()=>{
  assert.throws(()=>edit({...e,selected:ids[0]},{type:"merge"}),err=>err.code==="linked");
  assert.equal(a.units.length,6);
});
