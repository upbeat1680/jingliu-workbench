import {check,type Unit} from "./model.ts";
import {clean,type Tone} from "./decoration.ts";

export type SetEdit =
  |{type:"bundle";ids:string[]}
  |{type:"unbundle";group:number}
  |{type:"visibility";ids:string[];hide:boolean}
  |{type:"tint";ids:string[];tone?:Tone};

export function verifySets(units:Unit[]){
  const seen=new Set<number>();
  let prior=0;
  for(const [i,u] of units.entries()){
    const group=u.decoration?.group;
    if(group&&prior!==group){
      check(!seen.has(group)&&units[i+1]?.decoration?.group===group,"range");
      seen.add(group);
    }
    prior=group??0;
  }
}

export function members(units:Unit[],group:number){
  return units.filter(u=>u.decoration?.group===group).map(u=>u.id);
}
export function canBundle(units:Unit[],ids:string[]){
  const set=new Set(ids);
  const indexes=units.flatMap((u,i)=>set.has(u.id)&&!u.decoration?.group?[i]:[]);
  return indexes.length>=2&&indexes.length===ids.length&&indexes.at(-1)!-indexes[0]+1===ids.length;
}

// Presentation groups only. No parent links or logic nodes are reassigned.
export function changeSet(units:Unit[],op:SetEdit){
  const ids=op.type==="unbundle"?members(units,op.group):op.ids;
  const selected=new Set(ids);
  check(selected.size&&selected.size===ids.length&&units.filter(u=>selected.has(u.id)).length===ids.length,"reference");
  let group=1;
  if(op.type==="bundle"){
    check(canBundle(units,ids),"range");
    while(units.some(u=>u.decoration?.group===group))group++;
  }
  for(const [i,u] of units.entries()){
    if(!selected.has(u.id))continue;
    const d={...u.decoration};
    switch(op.type){
      case "bundle":d.group=group;break;
      case "unbundle":delete d.group;break;
      case "tint":if(op.tone)d.tint=op.tone;else delete d.tint;break;
      case "visibility":if(op.hide)d.hidden=true;else delete d.hidden;break;
    }
    const next={...u};
    if(clean(d))next.decoration=d;else delete next.decoration;
    units[i]=next;
  }
}
