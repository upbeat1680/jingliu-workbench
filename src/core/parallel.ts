import {check,type Alignment,type LogicAnalysis,type Source,type Span,type Ref} from "./model.ts";
import {combine,partition} from "./spans.ts";

export type ParallelOp =
 | {type:"addColumn"; source:Source}
 | {type:"removeColumn"; lang:string}
 | {type:"confirmCell"; lang:string; unit:string; confirmed:boolean}
 | {type:"joinCells"; lang:string; unit:string}
 | {type:"splitCell"; lang:string; unit:string; after:number; offset:number};

export const startKey=(ref:Ref)=>ref.chapter*1000+ref.verse;
export const endKey=(ref:Ref)=>ref.chapter*1000+(ref.part?Number(ref.part.slice(1)):ref.verse);
export function alignedText(source:Source,spans:Span[]){
  return spans.map(s=>source.verses[s.verseIndex].text.slice(s.start,s.end)).join(source.id==="zh"?"":" ");
}

// Treat matching verse numbers as suggestions. Do not split a joined verse
// or infer a translated boundary from punctuation or relative lengths.
export function suggest(base:Source,target:Source,units:LogicAnalysis["units"]){
  const out:Alignment[]=[];
  let k=0;
  for(let i=0;i<units.length;){
    const unitIds:string[]=[];
    const spans:Span[]=[];
    let end=0;
    do {
      const u=units[i++];
      unitIds.push(u.id);
      end=Math.max(end,endKey(base.verses[u.spans.at(-1)!.verseIndex].ref));
      while(k<target.verses.length && startKey(target.verses[k].ref)<=end){
        const v=target.verses[k];
        end=Math.max(end,endKey(v.ref));
        spans.push({sourceId:target.id,verseIndex:k++,start:0,end:v.text.length});
      }
    }while(i<units.length && startKey(base.verses[units[i].spans[0].verseIndex].ref)<=end);
    out.push({targetSourceId:target.id,unitIds,spans,confirmed:false});
  }
  check(k===target.verses.length,"reference");
  return out;
}

function combineCells(a:Alignment,b:Alignment):Alignment{
  return {...a,unitIds:[...a.unitIds,...b.unitIds],spans:combine(a.spans,{id:"",spans:b.spans}),confirmed:false};
}

export function editParallel(sources:Source[],a:LogicAnalysis,op:ParallelOp){
  const base=sources[0];
  if(op.type==="addColumn"){
    check(base.credit && op.source.credit && !sources.some(s=>s.id===op.source.id),"duplicate");
    a.alignments.push(...suggest(base,op.source,a.units));
    return [...sources,op.source];
  }
  const src=sources.slice(1).find(s=>s.id===op.lang);
  check(src,"reference");
  if(op.type==="removeColumn"){
    a.alignments=a.alignments.filter(c=>c.targetSourceId!==src.id);
    return sources.filter(s=>s!==src);
  }
  const i=a.alignments.findIndex(c=>c.targetSourceId===src.id && c.unitIds[0]===op.unit);
  check(i>=0,"reference");
  const c=a.alignments[i];
  if(op.type==="confirmCell")c.confirmed=op.confirmed;
  else if(op.type==="joinCells"){
    const next=a.alignments[i+1];
    check(next?.targetSourceId===src.id,"range");
    a.alignments.splice(i,2,combineCells(c,next));
  }else{
    const {after,offset}=op;
    check(Number.isInteger(after)&&after>0&&after<c.unitIds.length,"range");
    check(Number.isInteger(offset)&&offset>=0&&offset<=alignedText(src,c.spans).length,"boundary");
    const {left,right}=partition(c.spans,offset,src.id==="zh"?0:1);
    a.alignments.splice(i,1,
      {...c,unitIds:c.unitIds.slice(0,after),spans:left,confirmed:false},
      {...c,unitIds:c.unitIds.slice(after),spans:right,confirmed:false});
  }
  return sources;
}

export function afterDivide(a:LogicAnalysis,id:string,right:string){
  for(const c of a.alignments){
    const at=c.unitIds.indexOf(id);
    if(at<0)continue;
    c.unitIds.splice(at+1,0,right);
    c.confirmed=false;
  }
}
export function afterJoin(a:LogicAnalysis,left:string,right:string){
  for(let i=0;i<a.alignments.length;i++){
    const c=a.alignments[i];
    if(!c.unitIds.includes(left))continue;
    if(!c.unitIds.includes(right)){
      const next=a.alignments[i+1];
      check(next?.targetSourceId===c.targetSourceId && next.unitIds[0]===right,"reference");
      a.alignments.splice(i,2,combineCells(c,next));
    }
    const merged=a.alignments[i];
    merged.unitIds=merged.unitIds.filter(id=>id!==right);
    merged.confirmed=false;
  }
}
