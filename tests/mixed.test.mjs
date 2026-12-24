import assert from "node:assert/strict";
import test from "node:test";
import {individualArrows,wordTracks} from "../src/layout/individual.ts";
const link=(childId,parentId,pin=false)=>({childId,parentId,...(pin?{arrow:"word",anchor:{start:2,end:4}}:{})});
const positions=(levels,step=52)=>levels.map((level,i)=>{
  const x=90+step*level;
  return {id:String(i+1),x,textStart:x+19,top:8+i*60,mid:30+i*60,bottom:52+i*60};
});
const rows=positions([0,1,1,2,1,2]);
const links=[link("2","1"),link("3","1"),link("4","1",true),link("5","1"),link("6","5")];
function route(boxes=rows,edges=links,end=163,wrapped=false){
  const lines=individualArrows(boxes,edges,75);
  const pins=new Map(edges.filter(l=>l.anchor).map(l=>[l.childId,{end,wrapped}]));
  return {lines,pins,tracks:wordTracks(boxes,edges,lines,pins,75)};
}
test("Ephesians 4 to word on 1 leaves the three sibling shafts and tips unobscured",()=>{
  const {tracks,lines,pins}=route();
  assert.deepEqual([...tracks],[["4",153]]);
  assert.deepEqual(["2","3","5"].map(id=>lines.get(id).x),[119,105,91]);
  assert.equal(pins.get("4").end,163);
  assert.equal(tracks.get("4")-lines.get("2").x,34);
});
test("all supported indentation widths keep a clear path for the sample",()=>{
  for(let step=24;step<=84;step+=2){
    const boxes=positions([0,1,1,2,1,2],step);
    const {tracks,lines}=route(boxes);
    const x=tracks.get("4");
    assert.ok(x>=75&&x<=boxes[3].x-12&&x<=boxes[1].textStart-6);
    assert.ok(Math.abs(x-boxes[1].x)>=10);
    for(const id of ["2","3","5"])assert.ok(Math.abs(lines.get(id).x-x)>=10);
  }
});
test("a word before the inner strip or on a wrapped line uses the outer margin",()=>{
  assert.ok(route(rows,links,110).tracks.get("4")<=rows[1].x-15);
  assert.ok(route(rows,links,163,true).tracks.get("4")<=rows[0].x-16);
});
test("a narrow gap beside a grip prevents a route through text",()=>{
  const tight=rows.map(r=>r.id==="3"?{...r,textStart:r.x+13}:r);
  assert.ok(route(tight).tracks.get("4")<=tight[2].x-15);
});
test("shared vertical spans reserve a track even when links are listed backwards",()=>{
  const edges=[link("2","1"),link("3","1"),link("4","1",true),link("5","1",true)];
  const a=route(rows,edges),b=route(rows,edges.toReversed());
  assert.deepEqual(a.tracks,b.tracks);
  assert.ok(Math.abs(a.tracks.get("4")-a.tracks.get("5"))>=10);
});
test("reversing reading order keeps the same gap on a downward connection",()=>{
  const edges=[link("1","4",true),link("2","4"),link("3","4")];
  const {tracks}=route(positions([2,1,1,0]),edges);
  assert.equal(tracks.get("1"),153);
});
test("disjoint links can reuse a track and plain links require no word routes",()=>{
  const boxes=positions([0,1,2,0,1,2]);
  const edges=[link("3","1",true),link("6","4",true)];
  assert.deepEqual([...route(boxes,edges).tracks],[["3",153],["6",153]]);
  assert.equal(route(rows,links.filter(l=>!l.anchor)).tracks.size,0);
});
