import type { PhraseAnalysis } from "../core/model.ts";

type Row={id:string;x:number;mid:number};
export type BranchPart={path:string;stem:string;tip:string;active:boolean;lit:boolean;dot?:{x:number;y:number}};

// Use the parent grip as the common endpoint. Coordinates increase in the
// reading direction. The SVG mirrors the finished diagram for Hebrew.
export function branches(rows:Row[],links:PhraseAnalysis["links"],selected:string) {
  const index=new Map(rows.map((r,i)=>[r.id,i]));
  const parents=new Map(links.map(e=>[e.childId,e.parentId]));
  const chain=new Set<string>();
  let id=selected;
  while(parents.has(id)&&!chain.has(id)){chain.add(id);id=parents.get(id)!;}
  const groups=new Map<string,typeof links>();
  const result=new Map<string,BranchPart>();
  for(const e of links){
    const i=index.get(e.childId), p=index.get(e.parentId);
    if(i===undefined||p===undefined||i===p||e.anchor||(e.arrow??"phrase")!=="phrase")continue;
    const key=e.parentId+(i<p?":above":":below");
    const group=groups.get(key)??[];
    group.push(e);groups.set(key,group);
  }
  for(const group of groups.values()){
    const first=group[0], parent=index.get(first.parentId)!;
    const root=rows[parent], x=root.x;
    const step=index.get(first.childId)!>parent?1:-1;
    const same=group.every(({style:s})=>s?.color===first.style?.color&&
      s?.pattern===first.style?.pattern&&s?.weight===first.style?.weight);
    // A mixed style or intervening row in the gutter needs separate paths.
    if(!same)continue;
    group.sort((a,b)=>step*(index.get(a.childId)!-index.get(b.childId)!));
    const far=index.get(group[group.length-1].childId)!;
    const span=rows.slice(Math.min(parent,far),Math.max(parent,far)+1);
    if(span.some(r=>r!==root&&r.x-x<23))continue;
    const tipY=root.mid+step*12;
    let last=tipY+step*7;
    let litUntil=-1;
    const segments=group.map((e,i)=>{
      const a=rows[index.get(e.childId)!];
      const active=chain.has(a.id)||root.id===selected;
      if(active)litUntil=i;
      return {a,active};
    });
    segments.forEach(({a,active},i)=>{
      const y=a.mid;
      const end=i===segments.length-1;
      const r=end?Math.min(8,(a.x-x-10)/2):0;
      const path="M "+(a.x-10)+" "+y+" H "+(x+r)+(r?" Q "+x+" "+y+" "+x+" "+(y-step*r):"");
      const stem="M "+x+" "+(y-step*r)+" V "+last;
      const tip=i===0?"M "+x+" "+tipY+" l -4.3 "+(step*8)+" h 8.6 Z":"";
      result.set(a.id,{path,stem,tip,active,lit:i<=litUntil,dot:end?undefined:{x,y}});
      last=y;
    });
  }
  return result;
}
