import assert from "node:assert/strict";
import test from "node:test";
import {fit,placeMenu} from "../src/layout/popup.ts";
const screen={width:1162,height:638};
const view={left:0,right:874,top:162,bottom:613};
const text={left:96,right:424,top:170,bottom:470,weight:3};
const anchor={left:212,right:230,top:180,bottom:202};
for(const [type,width,height] of [["word",252,158],["row",252,232],["style",264,293]]){
  test(type+" menu fits to the right of the passage, before the inspector",()=>{
    const p=placeMenu({width,height},screen,view,anchor,[text],false);
    assert.ok(p.x>=text.right+6 && p.x+width<view.right);
    assert.ok(p.y>=view.top && p.y+height<view.bottom);
  });
}
test("Hebrew menu has a free lane on the left",()=>{
  const b={...text,left:450,right:860};
  const p=placeMenu({width:252,height:158},screen,view,{...anchor,left:710,right:770},[b],true);
  assert.ok(p.x+252<=b.left-6);
});
test("manual moves clamp both corners to the viewport",()=>{
  const menu={width:264,height:293};
  assert.deepEqual(fit(-100,-10,menu,screen),{x:8,y:8});
  assert.deepEqual(fit(1400,760,menu,screen),{x:890,y:337});
});
test("narrow view places palette above a bottom arrow when no side lane fits",()=>{
  const area={left:0,right:390,top:270,bottom:616};
  const target={left:112,right:121,top:512,bottom:526};
  const p=placeMenu({width:264,height:293},{width:390,height:638},area,target,[{...target,weight:14}],false);
  assert.ok(p.y+293<target.top&&p.y>=8&&p.x>=8&&p.x+264<390);
});
