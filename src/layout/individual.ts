import type { PhraseAnalysis } from "../core/model.ts";

type Row={id:string;x:number;mid:number;top:number;bottom:number};
type Span={lo:number;hi:number;x:number};
export type Arrow={path:string;tip:string;x:number;end:number;to:number};

// Each simultaneous run gets its own horizontal position. Reuse space only
// after a run ends. In crowded margins split the widest unoccupied gap.
function track(left:number,right:number,used:number[],pitch:number) {
  const sorted=used.filter(x=>x>left-pitch&&x<right+pitch).sort((a,b)=>b-a);
  let x=right;
  for(const other of sorted)if(Math.abs(other-x)<pitch)x=other-pitch;
  if(x>=left)return x;
  let best=left,space=-1;
  const consider=(value:number,d:number)=>{if(d>space){space=d;best=value;}};
  let last:number|undefined;
  for(const other of sorted){
    if(last===undefined)consider(right,right-other);
    else if(other<=right&&last>=left)consider((other+last)/2,(last-other)/2);
    last=other;
  }
  if(last!==undefined)consider(left,last-left);
  return Math.max(left,Math.min(best,right));
}

// If several simultaneous links run along an unindented row, make a
// bounded amount of extra room in the gutter, shared by every display mode.
export function marginForArrows(ids:string[],stops:Map<string,number>,links:PhraseAnalysis["links"]){
  const index=new Map(ids.map((id,i)=>[id,i]));
  const changes=ids.map(()=>0),flat=ids.map(()=>0);
  for(const e of links){
    const i=index.get(e.childId),j=index.get(e.parentId);
    if(i===undefined||j===undefined||i===j||e.anchor||(e.arrow??"phrase")!=="phrase")continue;
    const lo=Math.min(i,j),hi=Math.max(i,j);
    changes[lo]++;changes[hi]--;
    if(stops.get(e.childId)===0||ids.slice(lo+1,hi).some(id=>stops.get(id)===0)){
      flat[lo]++;flat[hi]--;
    }
  }
  let all=0,left=0,extra=0;
  for(let i=0;i<ids.length;i++){
    all+=changes[i];left+=flat[i];
    extra=Math.max(extra,(all-4)*14,left?5+(left-1)*14:0);
  }
  return Math.min(70,extra);
}

export function individualArrows(rows:Row[],links:PhraseAnalysis["links"],floor:number,reading=false){
  const index=new Map(rows.map((r,i)=>[r.id,i]));
  const result=new Map<string,Arrow>();
  const runs:Span[]=[];
  const edges=links.flatMap(e=>{
    const i=index.get(e.childId),j=index.get(e.parentId);
    if(i===undefined||j===undefined||i===j||e.anchor||(e.arrow??"phrase")!=="phrase")return [];
    return [{i,j,lo:Math.min(i,j),hi:Math.max(i,j)}];
  }).sort((a,b)=>(a.hi-a.lo)-(b.hi-b.lo)||a.i-b.i);
  const counts=new Map<string,number>();
  if(reading)for(const {i,j} of edges){
    const key=j+":"+Math.sign(i-j);
    counts.set(key,(counts.get(key)??0)+1);
  }
  const ports=new Map<string,number[]>();
  for(const {i,j,lo,hi} of edges){
    const a=rows[i],b=rows[j],sign=i>j?1:-1;
    const inside=rows.slice(lo+1,hi);
    const spread=reading?Math.min(28,((counts.get(j+":"+sign)??1)-1)*7):29;
    const cap=Math.min(a.x-17,b.x+spread,...inside.map(row=>row.x-15));
    const inUse=runs.filter(t=>t.lo<hi&&t.hi>lo).map(t=>t.x);
    const x=track(Math.min(floor,cap-2),cap,inUse,14);
    runs.push({lo,hi,x});
    const r=Math.min(reading?1.5:8,(a.x-9-x)/2);
    let path="M "+(a.x-9)+" "+a.mid+" H "+(x+r)+" Q "+x+" "+a.mid+" "+x+" "+(a.mid-sign*r);
    const key=j+":"+sign;
    const taken=ports.get(key)??[];

    let end=x;
    // Flat or reversed indentation can leave the track far outside the
    // target. Return through the margin of that row, never across its text.
    if(b.x-x>46||taken.some(other=>Math.abs(other-x)<8)){
      end=track(Math.max(floor,b.x-41),b.x+28,taken,12);
    }
    const size=Math.max(1.8,Math.min(4.2,...taken.map(other=>Math.abs(end-other)*.38)));
    const to=reading?(sign>0?Math.max(b.mid+9,b.bottom-4):Math.min(b.mid-9,b.top+4)):
      sign>0?Math.max(b.mid+14,b.bottom-4):Math.min(b.mid-14,b.top+4);
    const base=to+sign*7;
    if(end!==x){
      const bend=Math.min(5,Math.abs(end-x)/2);
      const dir=Math.sign(end-x);
      const y=base+sign*bend;
      path+=" V "+(y+sign*bend)+" Q "+x+" "+y+" "+(x+dir*bend)+" "+y+
        " H "+(end-dir*bend)+" Q "+end+" "+y+" "+end+" "+base;
    }else path+=" V "+base;
    const tip="M "+end+" "+to+" l "+(-size)+" "+(sign*8)+" h "+(size*2)+" Z";
    taken.push(end);ports.set(key,taken);
    result.set(a.id,{path,tip,x,end,to});
  }
  return result;
}

type PinRow={id:string;x:number;textStart:number};
type PinTarget={end:number;wrapped:boolean};

// All coordinates are measured from the reading edge, including for Hebrew.
// Reserve the actual shafts and tips of phrase arrows before fitting word links.
export function wordTracks(rows:PinRow[],links:PhraseAnalysis["links"],ordinary:ReadonlyMap<string,Arrow>,
  targets:ReadonlyMap<string,PinTarget>,floor:number){
  const result=new Map<string,number>();
  if(!targets.size)return result;
  const index=new Map(rows.map((r,i)=>[r.id,i]));
  const reserved:Span[]=[];
  const pins=links.flatMap(({childId,parentId})=>{
    const i=index.get(childId),j=index.get(parentId);
    if(i===undefined||j===undefined||i===j)return [];
    const lo=Math.min(i,j),hi=Math.max(i,j);
    const line=ordinary.get(childId);
    if(line){
      reserved.push({lo,hi,x:line.x});
      if(line.end!==line.x)reserved.push({lo,hi,x:line.end});
    }
    const target=targets.get(childId);
    return target?[{i,j,lo,hi,...target}]:[];
  }).sort((a,b)=>(a.hi-a.lo)-(b.hi-b.lo)||a.i-b.i);
  for(const {i,j,lo,hi,end,wrapped} of pins){
    const inside=rows.slice(lo+1,hi);
    const used=reserved.filter(t=>t.lo<hi&&t.hi>lo).map(t=>t.x);
    const source=rows[i];
    // A clear strip between the grips and the text avoids crossing sibling
    // arms. Only take it when every intervening row has enough clearance.
    const strip=Math.min(...inside.map(r=>Math.min(r.x+11,r.textStart-6)));
    const clear=!wrapped&&inside.length>0&&strip<=source.x-12&&strip<=end&&strip>=floor
      &&inside.every(r=>strip<=r.x-15||strip>=r.x+10)
      &&used.every(x=>Math.abs(strip-x)>=10);
    const cap=Math.min(source.x,wrapped?rows[j].x-16:Infinity,...inside.map(r=>r.x-15));
    const x=clear?strip:track(Math.min(floor,cap),cap,used,12);
    reserved.push({lo,hi,x});
    result.set(source.id,x);
  }
  return result;
}

// The print layout places arrows in a fixed gutter separate from the text.
// Keep each endpoint on its own side of the parent and point towards its row.
export function printArrows(ids:string[],parents:Map<string,string>,centers:number[],x0:number,step:number){
  const index=new Map(ids.map((id,i)=>[id,i]));
  const slots=new Map<string,number[]>();
  const runs:Span[]=[];
  const result=new Map<string,string>();
  const edges=ids.flatMap((id,i)=>{
    const j=index.get(parents.get(id)??"");
    if(j===undefined||i===j)return [];
    return [{id,i,j,lo:Math.min(i,j),hi:Math.max(i,j)}];
  }).sort((a,b)=>(a.hi-a.lo)-(b.hi-b.lo)||a.i-b.i);
  for(const {id,i,j,lo,hi} of edges){
    const sign=i>j?1:-1;
    const key=j+":"+sign;
    const group=slots.get(key)??[];
    group.push(i);slots.set(key,group);
    const x=track(x0-77,x0-16,runs.filter(t=>t.lo<hi&&t.hi>lo).map(t=>t.x),11);
    runs.push({lo,hi,x});
    const count=edges.filter(e=>e.j===j&&Math.sign(e.i-j)===sign).length;
    const gap=Math.min(10,(step-4)/count);
    const y=centers[j]+sign*(4+(count-group.length)*gap);
    const d=Math.min(3.6,gap*.4);
    result.set(id,"M "+x0+" "+centers[i]+" H "+x+" V "+y+" H "+x0+" m -6 "+(-d)+" l 6 "+d+" -6 "+d);
  }
  return result;
}
