import {check,type WordPin} from "./model.ts";
import {sliceUnit,type PhraseProject} from "./phrases.ts";
import {penRange} from "./pen.ts";
import {actionRuns} from "./words.ts";
import {locate} from "./connections.ts";

export type Edge={id:string;start:number;end:number};

export function strokes(project:PhraseProject,left:Edge,right:Edge){
  const units=project.analyses[0].units;
  const i=units.findIndex(u=>u.id===left.id),j=units.findIndex(u=>u.id===right.id);
  check(i>=0&&j>=0&&!units[i].decoration?.hidden&&!units[j].decoration?.hidden,"reference");
  for(const [n,edge] of [[i,left],[j,right]] as const)
    check(penRange(sliceUnit(project,units[n]),edge),"boundary");
  const forward=i<j||i===j&&left.start<=right.start;
  const start=forward?left:right,end=forward?right:left;
  return units.slice(Math.min(i,j),Math.max(i,j)+1).flatMap(u=>{
    if(u.decoration?.hidden)return [];
    const text=sliceUnit(project,u);
    const pin=penRange(text,{start:u.id===start.id?start.start:0,end:u.id===end.id?end.end:text.length});
    return pin?[{id:u.id,...pin}]:[];
  });
}

const same=(x:WordPin,y:WordPin)=>x.verseIndex===y.verseIndex&&x.start===y.start&&x.end===y.end;
// Step through actual words (Chinese graphemes) within the same phrase.
// An arrow may not jump across another phrase or through its fixed endpoint.
export function stepPin(project:PhraseProject,index:number,side:"from"|"to",dir:-1|1){
  const a=project.analyses[0],edge=a.references?.[index];
  if(!edge)return;
  const chosen=edge[side],fixed=edge[side==="from"?"to":"from"];
  const space=a.baseSourceId==="zh"?0:1;
  const row=locate(a.units,chosen,space).id;
  const unit=a.units.find(u=>u.id===row)!;
  if(unit.decoration?.hidden)return;
  const text=project.sources[0].verses[chosen.verseIndex].text;
  const runs=actionRuns(text,a.baseSourceId).filter(r=>r.word);
  const begin=runs.findIndex(r=>r.end>chosen.start);
  let last=runs.length-1;
  while(last>=0&&runs[last].start>=chosen.end)last--;
  if(begin<0||last<begin||!runs[begin+dir]||!runs[last+dir])return;
  const pin={verseIndex:chosen.verseIndex,start:runs[begin+dir].start,end:runs[last+dir].end};
  if(!unit.spans.some(s=>s.verseIndex===pin.verseIndex&&s.start<=pin.start&&s.end>=pin.end))return;
  if(fixed.verseIndex===pin.verseIndex&&fixed.end>pin.start&&fixed.start<pin.end)return;
  if(a.references?.some((r,n)=>n!==index&&same(r[side],pin)&&same(r[side==="from"?"to":"from"],fixed)))return;
  return pin;
}
