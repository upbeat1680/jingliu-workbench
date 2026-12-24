import {connections} from "../core/connections.ts";
import {visualText,visualPin} from "../core/decoration.ts";
import {printArrows} from "./individual.ts";
import {ancestry,sliceUnit,type PhraseProject} from "../core/phrases.ts";
import {logicOf,outline} from "../core/discourse.ts";
import {forest} from "../core/tree.ts";
import {alignedText} from "../core/parallel.ts";
import {relations} from "../core/relations.ts";
import {citation,editionName} from "../core/scripture.ts";
import {diagram,depthOf,type RowBox} from "./diagram.ts";

export type PrintSettings={portrait:boolean;scale:number;notes:boolean;logic:boolean;zh:boolean;view:"both"|"bracket"|"arc"};
export type TextItem={kind:"text";x:number;y:number;value:string;lang:string;size:number;ink:string;bold:boolean};
export type Shape=TextItem|{kind:"path";d:string;ink:string;dx:number;dy:number;width:number}|
  {kind:"box";x:number;y:number;w:number;h:number;fill:string};
export type Sheet={w:number;h:number;fixed:Shape[];body:Shape[];top:number;offset:number;height:number};
export type Measure=(s:string,lang:string,size:number,bold:boolean)=>number;
const teal="#09685e",ink="#192e37",grey="#475d69",line="#d2dfdf";
export const fonts:Record<string,string>={
  he:'"SBL Hebrew","Ezra SIL","Times New Roman",serif',
  zh:'"Microsoft YaHei","Noto Sans CJK SC",sans-serif',
  el:'"Palatino Linotype","Times New Roman",serif',
  en:'Georgia,"Times New Roman",serif',ui:'"Segoe UI","Microsoft YaHei",sans-serif'
};
export function wrap(value:string,limit:number,measure:(s:string)=>number){
  const result:string[]=[];
  const graphemes=new Intl.Segmenter("und",{granularity:"grapheme"});
  const words=new Intl.Segmenter("und",{granularity:"word"});
  for(const paragraph of value.split(/\r\n?|\n/)){
    let current="";
    for(const {segment} of words.segment(paragraph)){
      if(measure(current+segment)<=limit){current+=segment;continue;}
      if(current && /^[。，；！？、：）》」』】]/u.test(segment)){
        const last=[...graphemes.segment(current)].at(-1)!;
        if(last.index>0&&measure(last.segment+segment)<=limit){
          result.push(current.slice(0,last.index));current=last.segment+segment;continue;
        }
      }
      if(current)result.push(current);
      current="";
      if(measure(segment)<=limit){current=segment;continue;}
      for(const {segment:g} of graphemes.segment(segment)){
        if(current && measure(current+g)>limit){result.push(current);current="";}
        current+=g;
      }
    }
    result.push(current);
  }
  return result;
}
export function paginate(heights:number[],capacity:number){
  if(!Number.isSafeInteger(capacity)||capacity<1)throw Error("Invalid page capacity");
  const pages:{start:number;end:number}[]=[];
  let start=0,n=0;
  for(const height of heights){
    if(!Number.isSafeInteger(height)||height<1)throw Error("Invalid row height");
    if(height>capacity-(n-start)&&n>start){pages.push({start,end:n});start=n;}
    n+=height;
    while(n-start>capacity){pages.push({start,end:start+capacity});start+=capacity;}
  }
  if(n>start)pages.push({start,end:n});
  return pages;
}
function label(a:Shape[],x:number,y:number,value:string,size=14,lang="ui",color=ink,bold=false){
  a.push({kind:"text",x,y,value,lang,size,ink:color,bold});
}
function box(a:Shape[],x:number,y:number,w:number,h:number,fill=line){a.push({kind:"box",x,y,w,h,fill});}
function path(a:Shape[],d:string,dx=0,dy=0,color=teal,width=1.6){a.push({kind:"path",d,dx,dy,ink:color,width});}

export function sheets(project:PhraseProject,settings:PrintSettings,measure:Measure){
  const {portrait,scale,notes,zh,logic,view}=settings;
  const t=(a:string,b:string)=>zh?a:b;
  const w=portrait?860:1216,h=portrait?1216:860;
  const src=project.sources[0],phrase=project.analyses[0];
  const a=logic?logicOf(project):undefined;
  const units=a?.units??phrase.units;
  const sources=logic?project.sources:[src];
  const tree=a?forest(a):[],levels=depthOf(tree),meta=a?outline(a):undefined;
  const indexes=new Map(units.map((u,i)=>[u.id,i]));
  const lane=zh?64:60;
  const side=levels?lane*(levels+.5):0;
  const num=96;
  const room=w-72-num;
  const minText=sources.length*164;
  const ledger=side*(view==="both"?2:1)>room-minText;
  const left=logic?(ledger||view==="arc"?0:side):84;
  const right=logic?(ledger||view==="bracket"?0:side):207;
  const x0=36+left,x1=w-36-right;
  const cw=(x1-x0-num)/sources.length;
  const step=Math.ceil((sources.some(s=>s.id==="he")?35:30)*scale);
  const top=106,capacity=Math.floor((h-top-58)/step);
  const heights=units.map(()=>2);
  const lines=(text:string,width:number,size:number,lang:string)=>wrap(text,width-5,v=>measure(v,lang,size,false));
  const {parents,depths}=ancestry(phrase);
  const hidden=new Set(units.filter(u=>!logic&&u.decoration?.hidden).map(u=>u.id));
  for(const [id,parent] of parents)if(hidden.has(id)||hidden.has(parent))parents.delete(id);
  const indent=units.map(u=>logic?0:Math.min(cw*.42,(u.indent??depths.get(u.id)??0)*24));
  const blocks:{i:number;last:number;col:number;text:string[];size:number;lang:string}[]=[];
  const appendix:{text:string;color:string;lang:string}[]=[];
  const detail=(text:string,color=ink,lang="ui")=>appendix.push({text,color,lang});
  function block(i:number,last:number,col:number,value:string){
    const lang=sources[col].id;
    const size=(lang==="he"?22:lang==="el"?19:18)*scale;
    const text=lines(value,cw-21-(col?0:indent[i]),size,lang);
    const slots=heights.slice(i,last+1).reduce((n,k)=>n+k,0);
    let need=text.length+1-slots;
    for(let k=i;need>0;need--){heights[k]++;k=k===last?i:k+1;}
    blocks.push({i,last,col,text,size,lang});
  }
  const ids=units.map((u,i)=>{
    const from=src.verses[u.spans[0].verseIndex].ref,to=src.verses[u.spans.at(-1)!.verseIndex].ref;
    return src.credit?citation(from,to):String(i+1);
  });
  const colNotes:string[][]=[];
  const headers:string[][]=[],above:number[]=[],values:string[]=[];
  units.forEach((u,i)=>{
    const d=logic||hidden.has(u.id)?undefined:u.decoration;
    const title=d?.heading;
    headers[i]=title?wrap(title,cw-indent[i]-26,s=>measure(s,"ui",15*scale,true)):[];
    above[i]=(d?.gap??0)+headers[i].length;
    values[i]=hidden.has(u.id)?t("〔已隐藏〕","[Hidden]"):visualText(sliceUnit(project,u),d?.tabs);
    block(i,i,0,values[i]);
    if(!logic){
      const parent=parents.get(u.id);
      const tags=hidden.has(u.id)?[]:[d?.group?"G"+d.group:"",u.marks?.relation,u.marks?.category,parent?"→ "+(indexes.get(parent)!+1):""].filter(Boolean);
      colNotes[i]=lines(tags.join(" · "),right-16,14,"ui");
      heights[i]=Math.max(heights[i],colNotes[i].length+1)+above[i];
    }
  });
  const flags:{i:number;last:number;col:number;info:string}[]=[];
  if(a)for(const c of a.alignments){
    const i=indexes.get(c.unitIds[0])!,last=indexes.get(c.unitIds.at(-1)!)!;
    const col=sources.findIndex(s=>s.id===c.targetSourceId),source=sources[col];
    block(i,last,col,alignedText(source,c.spans)||"—");
    const span=c.spans,tag=span.length?citation(source.verses[span[0].verseIndex].ref,source.verses[span.at(-1)!.verseIndex].ref):"—";
    flags.push({i,last,col,info:tag+(last>i?" · #"+(i+1)+"–"+(last+1):"")+(c.confirmed?"":t(" · 待核对"," · Review"))});
  }
  const rows=new Map<string,RowBox>();
  const y=[0];
  units.forEach((u,i)=>{
    y.push(y[i]+heights[i]*step);
    rows.set(u.id,{top:y[i],bottom:y[i+1]});
  });
  const body:Shape[]=[];
  box(body,x0,0,x1-x0,1);
  const center=(i:number)=>(y[i]+above[i]*step+y[i+1])/2;
  const arrows=logic?undefined:printArrows(units.map(u=>u.id),parents,units.map((_,i)=>center(i)),x0,step);
  units.forEach((u,i)=>{
    const cy=center(i),role=meta?.spans.get(u.id)?.role;
    const star=role==="nucleus"?" ★":role==="dependent"?t(" 次"," S"):"";
    label(body,x0+7,cy-3,"#"+(i+1)+star,13,"ui",teal,true);
    if(src.credit)label(body,x0+7,cy+15,ids[i],11,"ui",grey);
    box(body,x0,y[i+1]-1,num+cw,1);
    if(!logic){
      const arrow=arrows?.get(u.id);
      if(arrow){
        const link=phrase.links.find(l=>l.childId===u.id);
        const color=link?.style?.color??(link?.anchor?"#265fb4":"#a46a00");
        path(body,arrow,0,0,color,link?.style?.weight==="bold"?2.5:link?.style?.weight==="thin"?1.1:1.6);
      }
      colNotes[i].forEach((v,j)=>label(body,x1+10,y[i]+(j+1+above[i])*step,v,14,"ui",teal));
    }
  });
  for(let col=0;col<=sources.length;col++)box(body,x0+num+col*cw,0,1,y.at(-1)!);
  for(const f of flags){
    const x=x0+num+cw*f.col;
    label(body,x+10,y[f.i]+12,f.info,11,"ui",grey);
    box(body,x,y[f.last+1]-1,cw,1);
  }
  for(const b of blocks){
    const start=y[b.i]+above[b.i]*step,end=y[b.last+1];
    const x=x0+num+cw*b.col;
    const bx=b.lang==="he"?x+cw-10-(b.col?0:indent[b.i]):x+10+(b.col?0:indent[b.i]);
    const shift=Math.floor((end-start-b.text.length*step)/step/2);
    const centerText=end-start<=capacity*step && b.last===b.i;
    const adjust=centerText?((end-start)/step-b.text.length)/2-shift+(b.col ? .05 : -.08):0;
    // Very long multi-row translations may cross page cuts. Keep baselines inside line slots.
    const baseline=centerText?shift+adjust+.78:Math.max(b.col?1:0,shift)+.72;
    const d=logic||hidden.has(units[b.i].id)?undefined:units[b.i].decoration;
    const rtl=b.lang==="he";
    const paper={sun:"#ffec99",leaf:"#b9efc7",sky:"#bfe6ff",rose:"#ffd0d3",iris:"#e5ceff"};
    if(d?.heading){
      headers[b.i].forEach((str,j)=>{
        const size=15*scale;
        label(body,rtl?bx-measure(str,"ui",size,true):bx,start+(j-headers[b.i].length+.91)*step,str,size,"ui",teal,true);
      });
    }
    const width=(s:string)=>measure(s,b.lang,b.size,false);
    const fills=d?.washes?.map(mark=>({...visualPin(d.tabs,mark),tone:mark.tone}))??[];
    if(d?.tint)box(body,x+2,start,4,end-start-1,paper[d.tint]);
    const under=d?.underlines?.map(mark=>visualPin(d.tabs,mark))??[];
    let cursor=0,first=0,widest=0,low=0;
    b.text.forEach((str,j)=>{
      const base=start+(j+baseline)*step;
      if(d){
        const len=width(str);
        widest=Math.max(widest,len);
        while(first<fills.length&&fills[first].end<=cursor)first++;
        for(let k=first;k<fills.length&&fills[k].start<cursor+str.length;k++){
          const mark=fills[k],from=width(str.slice(0,Math.max(0,mark.start-cursor)));
          const to=width(str.slice(0,mark.end-cursor));
          if(to>from)box(body,rtl?bx-to:bx+from,base-.73*step,to-from,.92*step,paper[mark.tone]);
        }
        while(low<under.length&&under[low].end<=cursor)low++;
        for(let k=low;k<under.length&&under[k].start<cursor+str.length;k++){
          const mark=under[k],from=width(str.slice(0,Math.max(0,mark.start-cursor)));
          const to=width(str.slice(0,mark.end-cursor));
          if(to>from)box(body,rtl?bx-to:bx+from,base+.16*step,to-from,1.6,"#3064bc");
        }
        cursor+=str.length;
        if(values[b.i][cursor]==="\r")cursor++;
        if(values[b.i][cursor]==="\n")cursor++;
      }
      label(body,bx,base,str,b.size,b.lang);
    });
    if(d?.box){
      const x=rtl?bx-widest-5:bx-5;
      const y0=start+(baseline-.84)*step;
      const y1=Math.min(end-3,y0+b.text.length*step+.15*step);
      path(body,"M "+x+" "+y0+" h "+(widest+10)+" V "+y1+" H "+x+" Z",0,0,teal,1.4);
    }
  }
  const rel=(r:keyof typeof relations|null)=>r?relations[r][zh?0:1]:t("待定","Unset");
  if(a&&meta){
    for(const kind of ["bracket","arc"] as const){
      if(ledger||view!=="both"&&kind!==view)continue;
      const dx=kind==="bracket"?36:x1;
      const marks=diagram(tree,rows,kind,lane).marks;
      for(const m of marks)for(const d of m.paths)path(body,d,dx);
      for(const m of marks){
        const title=zh?rel(m.relation):m.relation?relations[m.relation][2]:"?";
        const text=(meta.spans.get(m.id)?.role==="nucleus"?"★":"")+title;
        const size=Math.min(12,12*(lane-8)/Math.max(1,measure(text,"ui",12,true)));
        box(body,dx+m.x-lane/2+2,m.y-12,lane-4,24,"#e2f2ef");
        label(body,dx+m.x-measure(text,"ui",size,true)/2,m.y+4,text,size,"ui",teal,true);
      }
    }
    if(notes&&a.summary)detail(t("中心思想　","Main idea  ")+a.summary,teal);
    for(const g of meta.groups){
      if(!ledger&&!(notes&&g.note))continue;
      const span=meta.spans.get(g.id)!;
      const members=g.children.map(c=>{
        const v=meta.spans.get(c.nodeId)!;
        return (c.role==="nucleus"?"★":"")+"#"+(v.first+1)+(v.last===v.first?"":"–"+(v.last+1));
      });
      detail("#"+(span.first+1)+"–"+(span.last+1)+"  "+rel(g.relationId)+"   "+members.join("  /  "),teal);
      if(notes&&g.note)detail(g.note);
    }
  }else{
    units.forEach((u,i)=>{if(!hidden.has(u.id)&&notes&&u.marks?.memo)detail("#"+(i+1)+"   "+u.marks.memo);});
    for(const edge of connections(phrase)){
      if(hidden.has(edge.from.id)||hidden.has(edge.to.id))continue;
      const r=phrase.references![edge.index];
      const word=(v:typeof r.from)=>src.verses[v.verseIndex].text.slice(v.start,v.end);
      detail(word(r.from)+" → "+word(r.to)+(notes&&r.caption?"   "+r.caption:""),teal);
    }
  }
  // Keep complete subtrees on one sheet wherever their height permits.
  const chunks:number[]=[];
  function pack(branch:typeof tree[number]){
    const span=meta!.spans.get(branch.id)!;
    const height=(y[span.last+1]-y[span.first])/step;
    if(height<=capacity || "unitId" in branch)chunks.push(height);
    else branch.children.forEach(pack);
  }
  tree.forEach(pack);
  const pages:Sheet[]=paginate(a?chunks:heights,capacity).map(({start,end})=>({
    w,h,body,top,offset:start*step,height:(end-start)*step,fixed:[]}));
  // Labels near a page boundary stay entirely on one side of the cut.
  const cuts=pages.slice(1).map(p=>p.offset);
  for(const mark of body){
    if(mark.kind!=="box"||mark.fill!=="#e2f2ef")continue;
    const mid=mark.y+12;
    const cut=cuts.find(y=>Math.abs(y-mid)<15);
    if(cut===undefined)continue;
    const delta=cut+(mid<cut?-16:16)-mid;
    mark.y+=delta;
    const text=body[body.indexOf(mark)+1];
    if(text?.kind==="text")text.y+=delta;
  }
  const total=pages.length;
  const title=wrap(project.title,w-338,v=>measure(v,"ui",23,true));
  if(title.length>1)detail(project.title);
  for(const s of sources)if(s.credit)detail(s.credit,grey);
  const notesLines=appendix.flatMap(item=>lines(item.text,w-90,16,item.lang).map(str=>({...item,text:str})));
  const lastPage=pages.at(-1)!;
  let noteY=h;
  if(top+lastPage.height+84+notesLines.length*31<h-55 && notesLines.length){
    label(lastPage.fixed,39,top+lastPage.height+37,t("分析与经文来源","Analysis and sources"),15,"ui",teal,true);
    noteY=top+lastPage.height+70;
  }
  for(const item of notesLines){
    if(noteY+31>h-55){
      pages.push({w,h,body:[],fixed:[],top,offset:0,height:0});noteY=top+12;
    }
    label(pages.at(-1)!.fixed,39,noteY,item.text,16,item.lang,item.color);
    noteY+=31;
  }
  pages.forEach((page,i)=>{
    const f=page.fixed;
    label(f,36,42,title[0]+(title.length>1?"…":""),23,"ui",ink,true);
    label(f,w-204,42,"ScriptureFlow  /  经流",15,"ui",teal,true);
    box(f,36,59,w-72,2,teal);
    if(i<total){
      label(f,x0+6,89,t("行 / 节","Row / ref"),13,"ui",grey,true);
      sources.forEach((s,k)=>label(f,x0+num+k*cw+10,89,s.credit?editionName(s.id as "zh"|"el"|"he"|"en"):s.id.toUpperCase(),14,"ui",teal,true));
      if(!logic)label(f,x1+10,89,t("标注 / 上级行","Tags / Parent"),14,"ui",teal,true);
    }else label(f,39,89,t("分析与经文来源","Analysis and sources"),15,"ui",teal,true);
    box(f,36,h-44,w-72,1);
    const info=ledger?t("深层关系见附页","Nested groups in appendix"):logic?t("逻辑分析 · ★ 主项","Logic · ★ main"):t("短语分析 · 箭头指向上级","Phrases · arrows point to parent");
    label(f,36,h-20,info+(i>0&&i<total?t("    ↑ 接上页","    ↑ Continued"):"")+(i+1<total?t("    ↓ 续下页","    ↓ Continues"):""),13,"ui",grey);
    label(f,w-112,h-20,(i+1)+" / "+pages.length,13,"ui",teal,true);
  });
  return pages;
}
