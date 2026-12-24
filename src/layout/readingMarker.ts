import type {Ref} from "../core/model.ts";
import {citation,verseNumber} from "../core/scripture.ts";

// Display metadata never forms part of the text or a stored character range.
export function readingMarker(first:Ref,last:Ref,index:number,count:number,credited:boolean,row:number,priorChapter?:number){
  if(!credited)return {part:String(row),number:""};
  const spans=first.chapter!==last.chapter||first.verse!==last.verse;
  if(spans)return {part:"",number:citation(first,last)};
  const part=count>1&&index>=0?(index<26?String.fromCharCode(97+index):String(index+1)):"";
  const chapter=priorChapter!==undefined&&first.chapter!==priorChapter?first.chapter+":":"";
  return {part,number:index>0?"":chapter+verseNumber(first)};
}

// Only separate two families of arrowheads when both touch the same word
// from the same side. Keep both tips within the word's measured box.
export function jointTip(center:number,width:number,shared:boolean,kind:"word"|"reference"){
  return shared?center+(kind==="word"?-1:1)*Math.min(6,width*.32):center;
}
