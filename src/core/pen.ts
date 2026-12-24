import {boundaries} from "./phrases.ts";
import type {Anchor} from "./model.ts";
import type {Decoration,Tone} from "./decoration.ts";

export type Pen=Tone|"line"|"clear";

// Expand partial selections before touching vowel points or surrogate pairs.
export function penRange(text:string,range:Anchor){
  const edges=boundaries(text);
  let {start,end}=range;
  if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end>text.length||start>=end)return;
  while(!edges.has(start))start--;
  while(!edges.has(end))end++;
  const piece=text.slice(start,end);
  if(!piece.trim())return;
  const left=start+piece.length-piece.trimStart().length,right=start+piece.trimEnd().length;
  return {start:edges.has(left)?left:start,end:edges.has(right)?right:end};
}
function subtract<T extends Anchor>(items:T[]|undefined,{start,end}:Anchor,text:string){
  const result:T[]=[];
  for(const item of items??[]){
    if(item.end<=start||item.start>=end){result.push(item);continue;}
    if(item.start<start&&text.slice(item.start,start).trim())result.push({...item,end:start});
    if(item.end>end&&text.slice(end,item.end).trim())result.push({...item,start:end});
  }
  return result;
}
// The pen is additive. Repeating a stroke never toggles a mark off.
export function paintText(d:Decoration,pen:Pen,range:Anchor,text:string){
  const mark=penRange(text,range);
  if(!mark)return;
  if(pen==="clear"){
    d.washes=subtract(d.washes,mark,text);
    d.underlines=subtract(d.underlines,mark,text);
    return;
  }
  if(pen==="line"){
    const next:Anchor[]=[];
    for(const line of d.underlines??[]){
      if(line.end<mark.start||line.start>mark.end)next.push(line);
      else {mark.start=Math.min(mark.start,line.start);mark.end=Math.max(mark.end,line.end);}
    }
    d.underlines=[...next,mark].sort((a,b)=>a.start-b.start);
    return;
  }
  const washes=subtract(d.washes,mark,text);
  const next:typeof washes=[];
  for(const wash of washes){
    if(wash.tone===pen&&(wash.start===mark.end||wash.end===mark.start)){
      mark.start=Math.min(mark.start,wash.start);mark.end=Math.max(mark.end,wash.end);
    }else next.push(wash);
  }
  d.washes=[...next,{...mark,tone:pen}].sort((a,b)=>a.start-b.start);
}
