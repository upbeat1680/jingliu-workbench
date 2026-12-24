import test from "node:test";
import assert from "node:assert/strict";
import {readingMarker,jointTip} from "../src/layout/readingMarker.ts";
import {individualArrows} from "../src/layout/individual.ts";
const first={book:"EPH",chapter:2,verse:8},next={...first,verse:9};
test("a single verse number and four individual letter markers",()=>{
  const rows=[0,1,2,3].map(i=>readingMarker(first,first,i,4,true,i+1));
  assert.deepEqual(rows.map(r=>r.number),["8","","",""]);
  assert.deepEqual(rows.map(r=>r.part),["a","b","c","d"]);
  assert.deepEqual(readingMarker(next,next,0,2,true,5),{part:"a",number:"9"});
});
test("an unsplit verse has no artificial suffix",()=>{
  assert.deepEqual(readingMarker(first,first,0,1,true,1),{part:"",number:"8"});
});
test("preserve unusual source numbering and identify the next chapter",()=>{
  const special={...first,part:"–9"};
  assert.equal(readingMarker(special,special,0,1,true,1).number,"8–9");
  assert.equal(readingMarker(first,first,0,1,true,1,1).number,"2:8");
});
test("a merged row across verse boundaries retains its complete citation",()=>{
  assert.deepEqual(readingMarker(first,next,0,1,true,1),{number:"2:8–9",part:""});
});
test("legacy rows without verse metadata and very deep splits stay legible",()=>{
  assert.equal(readingMarker(first,first,0,1,false,7).part,"7");
  assert.equal(readingMarker(first,first,26,27,true,1).part,"27");
});
test("a single reading arrow returns to its letter and editing stays unchanged",()=>{
  const rows=[{id:"a",x:51,top:5,mid:20,bottom:35},{id:"b",x:119,top:41,mid:56,bottom:71}];
  const links=[{childId:"b",parentId:"a"}];
  assert.equal(individualArrows(rows,links,10,true).get("b").end,51);
  assert.equal(individualArrows(rows,links,10).get("b").end,80);
});
test("two origins sharing one word remain on opposite sides within its width",()=>{
  for(const width of [6,11,18,36,100]){
    const left=jointTip(100,width,true,"word"),right=jointTip(100,width,true,"reference");
    assert.ok(left>100-width/2&&left<100&&right<100+width/2&&right>100);
    assert.equal((left+right)/2,100);
    assert.equal(jointTip(100,width,false,"word"),100);
  }
});
