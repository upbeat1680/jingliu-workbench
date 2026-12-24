import {alignedText} from "./parallel.ts";
import {sliceUnit,type PhraseProject} from "./phrases.ts";
import type {LogicAnalysis,Source,Unit} from "./model.ts";

export type Match={row:number;lang:string;label:string};
export function fold(value:string){
  return value.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replaceAll("ς","σ").replace(/\s+/gu,"");
}

// Folding is confined to matching. Original strings and span indices remain intact.
export function lookupRows(p:PhraseProject,units:Unit[],query:string,names:string[],analysis?:LogicAnalysis,columns:Source[]=[]){
  const q=fold(query).replaceAll("：",":");
  const base=p.sources[0];
  const out:Match[]=[];
  if(!q)return out;
  const at=/^#?(\d+)$/.exec(q);
  const verse=/^(\d+):(\d+)([a-z])?$/.exec(q);
  const indexes=new Map(units.map((u,i)=>[u.id,i]));
  const add=(row:number,lang:string)=>out.push({row,lang,label:names[row]});
  if(at){
    const i=Number(at[1])-1;
    if(i>=0&&i<units.length)add(i,base.id);
    return out;
  }
  units.forEach((u,i)=>{
    if(verse){
      const [,ch,v,part]=verse;
      if(part ? names[i].toLowerCase()===q : u.spans.some(s=>{
        const ref=base.verses[s.verseIndex].ref;
        return +ch===ref.chapter && +v>=ref.verse && +v<=(ref.part?Number(ref.part.slice(1)):ref.verse);
      }))add(i,base.id);
    }else if(fold(sliceUnit(p,u)).includes(q))add(i,base.id);
  });
  if(!verse&&analysis)for(const c of analysis.alignments){
    const source=columns.find(s=>s.id===c.targetSourceId);
    if(source&&fold(alignedText(source,c.spans)).includes(q))add(indexes.get(c.unitIds[0])!,source.id);
  }
  return out.sort((a,b)=>a.row-b.row);
}

export function correspondingRow(from:Unit,to:Unit[]){
  const point=from.spans[0];
  return to.findIndex(u=>u.spans.some(s=>s.verseIndex===point.verseIndex&&s.start<=point.start&&s.end>point.start));
}
