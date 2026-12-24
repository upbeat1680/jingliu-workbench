import type {Anchor,PhraseAnalysis,LogicAnalysis} from "./model.ts";
import {wordRuns} from "./words.ts";
import {outline,selection} from "./discourse.ts";

export function canPoint(a:PhraseAnalysis,child:string,parent:string) {
  const ids=new Set(a.units.map(u=>u.id));
  if(!ids.has(child)||!ids.has(parent))return false;
  const parents=new Map(a.links.map(e=>[e.childId,e.parentId]));
  const seen=new Set([child]);
  let next:string|undefined=parent;
  while(next!==undefined){
    if(seen.has(next))return false;
    seen.add(next);
    next=parents.get(next);
  }
  return true;
}
export function anchors(text:string,lang:string):Anchor[]{
  return wordRuns(text,lang).filter(w=>w.word).map(({start,end})=>({start,end}));
}
export function previewGroup(a:LogicAnalysis,i:number,j:number){
  const first=Math.min(i,j),last=Math.max(i,j);
  if(first<0||last>=a.units.length||first===last)return;
  const {groups,spans}=outline(a);
  const existing=groups.find(g=>spans.get(g.id)?.first===first&&spans.get(g.id)?.last===last);
  if(existing)return {first,last,status:"existing" as const,count:existing.children.length};
  try{return {first,last,status:"ready" as const,count:selection(a,first,last).items.length};}
  catch{return {first,last,status:"blocked" as const,count:0};}
}
