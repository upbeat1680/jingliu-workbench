import {paintText,type Pen} from "./pen.ts";
import {check,type Anchor} from "./model.ts";

export const tones=["sun","leaf","sky","rose","iris"] as const;
export type Tone=typeof tones[number];
export type Wash=Anchor & {tone:Tone};
export type Decoration={tint?:Tone;group?:number;hidden?:true;underlines?:Anchor[];heading?:string;gap?:number;box?:true;tabs?:number[];washes?:Wash[]};
export type FormatAction=
  |{tool:"pen";pen:Pen;range:Anchor}
  |{tool:"underline";range:Anchor}
  |{tool:"heading";text:string}
  |{tool:"box"}
  |{tool:"gap";delta:number}
  |{tool:"tab";at:number}
  |{tool:"wash";range:Anchor;tone?:Tone};

export function validateDecoration(value:unknown,text:string,stops:Set<number>):asserts value is Decoration{
  check(value&&typeof value==="object"&&!Array.isArray(value));
  const keys=Object.keys(value);
  check(keys.length>0&&keys.every(k=>["heading","gap","box","tabs","washes","underlines","group","hidden","tint"].includes(k)));
  const d=value as Decoration;
  if("group" in d)check(typeof d.group==="number"&&Number.isInteger(d.group)&&d.group>=1&&d.group<=128);
  if("hidden" in d)check(d.hidden===true);
  if("tint" in d)check(d.tint&&tones.includes(d.tint));
  if("underlines" in d){
    check(Array.isArray(d.underlines)&&d.underlines.length&&d.underlines.length<=2048);
    let last=0;
    for(const p of d.underlines){
      check(p&&typeof p==="object"&&Object.keys(p).length===2&&stops.has(p.start)&&stops.has(p.end)&&p.start>=last&&p.end>p.start&&text.slice(p.start,p.end).trim(),"boundary");
      last=p.end;
    }
  }
  if("heading" in d)check(typeof d.heading==="string"&&d.heading.trim()&&d.heading.length<=80&&
    !/[\p{Cc}\p{Cs}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(d.heading));
  if("gap" in d)check(typeof d.gap==="number"&&Number.isInteger(d.gap)&&d.gap>=1&&d.gap<=4);
  if("box" in d)check(d.box===true);
  if("tabs" in d){
    check(Array.isArray(d.tabs)&&d.tabs.length>0&&d.tabs.length<=128);
    let last=-1;
    for(const at of d.tabs){check(stops.has(at)&&at>last&&at<text.length&&!/\s/u.test(text[at]),"boundary");last=at;}
  }
  if("washes" in d){
    check(Array.isArray(d.washes)&&d.washes.length>0&&d.washes.length<=2048);
    let last=0;
    for(const w of d.washes){
      check(w&&typeof w==="object"&&Object.keys(w).length===3&&tones.includes(w.tone));
      check(stops.has(w.start)&&stops.has(w.end)&&w.start>=last&&w.end>w.start&&text.slice(w.start,w.end).trim(),"boundary");
      last=w.end;
    }
  }
}

export function clean(d:Decoration){
  if(!d.underlines?.length)delete d.underlines;
  if(!d.group)delete d.group;
  if(!d.tint)delete d.tint;
  if(!d.box)delete d.box;
  if(!d.heading)delete d.heading;
  if(!d.gap)delete d.gap;
  if(!d.tabs?.length)delete d.tabs;
  if(!d.washes?.length)delete d.washes;
  return Object.keys(d).length?d:undefined;
}

export function decorate(before:Decoration|undefined,action:FormatAction,text:string){
  const d={...before};
  switch(action.tool){
    case "pen":paintText(d,action.pen,action.range,text);break;
    case "underline":{
      let {start,end}=action.range;
      const lines=d.underlines??[];
      const erase=lines.some(l=>l.start<=start&&l.end>=end);
      const result:Anchor[]=[];
      for(const line of lines){
        if(line.end<start||line.start>end){result.push(line);continue;}
        if(erase){
          if(line.start<start&&text.slice(line.start,start).trim())result.push({start:line.start,end:start});
          if(line.end>end&&text.slice(end,line.end).trim())result.push({start:end,end:line.end});
        }else{
          start=Math.min(start,line.start);end=Math.max(end,line.end);
        }
      }
      if(!erase)result.push({start,end});
      d.underlines=result.sort((a,b)=>a.start-b.start);
      break;
    }
    case "box":d.box=d.box?undefined:true;break;
    case "gap":d.gap=Math.max(0,Math.min(4,(d.gap??0)+action.delta));break;
    case "heading":d.heading=action.text.trim();break;
    case "tab":{
      const stops=new Set(d.tabs);
      if(!stops.delete(action.at))stops.add(action.at);
      d.tabs=Array.from(stops).sort((a,b)=>a-b);
      break;
    }
    case "wash":{
      const {start,end}=action.range;
      const next:Wash[]=[];
      for(const w of d.washes??[]){
        if(w.end<=start||w.start>=end){next.push(w);continue;}
        if(w.start<start&&text.slice(w.start,start).trim())next.push({...w,end:start});
        if(w.end>end&&text.slice(end,w.end).trim())next.push({...w,start:end});
      }
      if(action.tone)next.push({start,end,tone:action.tone});
      d.washes=next.sort((a,b)=>a.start-b.start);
      break;
    }
  }
  return clean(d);
}

// Local UTF-16 offsets never include layout padding. Split fragments retain
// their own highlights. A heading or gap belongs to the first fragment only.
export function splitDecor(d:Decoration|undefined,text:string,cut:number,start:number){
  function part(lo:number,hi:number,first:boolean){
    const washes:Wash[]=[];
    for(const w of d?.washes??[]){
      const a=Math.max(w.start,lo),b=Math.min(w.end,hi);
      if(a<b&&text.slice(a,b).trim())washes.push({start:a-lo,end:b-lo,tone:w.tone});
    }
    const underlines=(d?.underlines??[]).flatMap(l=>{
      const start=Math.max(l.start,lo),end=Math.min(l.end,hi);
      return start<end&&text.slice(start,end).trim()?[{start:start-lo,end:end-lo}]:[];
    });
    return clean({...(first?d:{box:d?.box,group:d?.group,tint:d?.tint}),underlines,washes,tabs:d?.tabs?.filter(t=>t>=lo&&t<hi).map(t=>t-lo)});
  }
  return [part(0,cut,true),part(start,text.length,false)];
}
export function joinDecor(a:Decoration|undefined,b:Decoration|undefined,offset:number){
  check(!b?.heading&&!b?.gap,"conflict");
  check(!a?.hidden&&!b?.hidden&&a?.group===b?.group&&(!a?.tint||!b?.tint||a.tint===b.tint),"conflict");
  const underlines=[...a?.underlines??[]];
  for(const line of b?.underlines??[]){
    const prior=underlines.at(-1);
    const start=line.start+offset,end=line.end+offset;
    if(prior&&prior.end===start)underlines[underlines.length-1]={start:prior.start,end};
    else underlines.push({start,end});
  }
  return clean({...a,box:a?.box||b?.box,tint:a?.tint??b?.tint,underlines,
    tabs:[...a?.tabs??[],...(b?.tabs??[]).map(t=>t+offset)],
    washes:[...a?.washes??[],...(b?.washes??[]).map(w=>({...w,start:w.start+offset,end:w.end+offset}))]});
}

const pad="\u2003\u2003";
export function visualText(text:string,tabs:number[]=[]){
  let result="",last=0;
  for(const pos of tabs){result+=text.slice(last,pos)+pad;last=pos;}
  return result+text.slice(last);
}
export function visualOffset(tabs:number[]|undefined,n:number,ending=false){
  if(!tabs)return n;
  let pos=n;
  for(const t of tabs){if(t>n||ending&&t===n)break;pos+=pad.length;}
  return pos;
}
export function logicalOffset(tabs:number[]|undefined,n:number){
  if(!tabs)return n;
  for(const t of tabs){if(t>=n)break;n=Math.max(t,n-pad.length);}
  return n;
}
export function logicalPin(tabs:number[]|undefined,pin:Anchor){
  return {start:logicalOffset(tabs,pin.start),end:logicalOffset(tabs,pin.end)};
}
export function visualPin(tabs:number[]|undefined,pin:Anchor){
  return {start:visualOffset(tabs,pin.start),end:visualOffset(tabs,pin.end,true)};
}
