import {test} from "node:test";
import assert from "node:assert/strict";
import {labelSpot} from "../src/layout/phraseLabel.ts";
const basic={grip:158,floor:75,width:24,shaft:119,word:false,rails:[91,105,169],after:274,limit:690};
const locate=(extra={})=>labelSpot({...basic,...extra});
test("a two-character relationship sits above its own arm and beside the handle",()=>{
  const spot=locate();
  assert.deepEqual(spot,{x:123,position:"arm"});
  assert.ok(spot.x>=basic.shaft+4&&spot.x+24<=basic.grip-11);
});
test("word arrows put the label on the source side below the elbow",()=>{
  assert.deepEqual(locate({grip:226,shaft:169,word:true}),{x:191,position:"word"});
});
test("a passing shaft sends a label to the end of the phrase",()=>{
  assert.deepEqual(locate({rails:[131]}),{x:286,position:"text"});
});
test("narrow stops and absent arrows fall back to the text",()=>{
  for(const shaft of [undefined,132,143])assert.equal(locate({shaft}).position,"text");
});
test("wrapped or very long labels keep the margin column when no slot fits",()=>{
  assert.equal(locate({width:94,limit:300}),undefined);
  assert.equal(locate({width:94,after:undefined}),undefined);
  assert.equal(locate({width:0}),undefined);
  assert.equal(locate({width:NaN}),undefined);
});
test("direction-neutral label coordinates mirror in a Hebrew diagram",()=>{
  const spot=locate(),width=600;
  const left=width-spot.x-basic.width;
  assert.ok(left>width-basic.grip&&left+basic.width<width-basic.shaft);
});
test("an obstructed inner lane and a full line do not cover the next column",()=>{
  for(const limit of [300,305,312])assert.equal(locate({rails:[135],limit}),undefined);
});
