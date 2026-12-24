import {penLane} from "../layout/penLanes.ts";
import {visualPin} from "../core/decoration.ts";
import {jointTip} from "../layout/readingMarker.ts";
import {labelSpot} from "../layout/phraseLabel.ts";
import {useRetarget,type Drop} from "./Retarget.tsx";
import { individualArrows, wordTracks } from "../layout/individual.ts";
import { branches, type BranchPart } from "../layout/branches.ts";
import { routes } from "../layout/lanes.ts";
import { connections } from "../core/connections.ts";
import { wordCurve } from "../layout/wordCurve.ts";
import { useEffect, useState, type CSSProperties, type RefObject } from "react";
import type { Anchor, ArrowKind, PhraseAnalysis, LineStyle } from "../core/model.ts";

type Line = {refIndex?:number;individual?:boolean;branch?:BranchPart;style?:LineStyle;id:string; path:string; tip:string; priority:number; kind:ArrowKind; mark?:string;point?:{x:number;y:number}};
type Props = { reading:boolean;zh:boolean;drop?:Drop; individual:boolean; pick?:(id:string,x:number,y:number,ref?:number)=>void; tree:boolean; host:RefObject<HTMLDivElement|null>; analysis:PhraseAnalysis; selected:string; rtl:boolean; refresh:string };

// The hidden copy uses the textarea's exact wrapping, font, direction and padding.
// Ranges locate words without inserting any marks in the editable text.
function findAnchor(el:HTMLElement,pin:Anchor|undefined,rtl:boolean) {
  const shadow=el.querySelector<HTMLElement>(".read-ink")??el.parentElement!.querySelector<HTMLElement>(".word-shadow");
  const node=shadow?.firstChild;
  if (!node || !node.textContent?.length) return;
  const range=document.createRange();
  const start=pin?.start ?? Math.max(0,node.textContent.search(/\S/));
  const end=pin?.end ?? Math.min(node.textContent.length,start+1);
  if (start>=end || end>node.textContent.length) return;
  range.setStart(node,start);range.setEnd(node,end);
  const rect=Array.from(range.getClientRects()).find(r=>r.width>0);
  if(!rect) return;
  const x=pin ? (rect.left+rect.right)/2 : rtl ? rect.right-4 : rect.left+4;
  return {x,rect};
}

export function DependencyLines({reading,host,analysis,selected,rtl,refresh,tree,individual,pick,drop,zh}:Props) {
  const aim=useRetarget(analysis,rtl,drop,(id,x,y)=>pick?.(id,x,y,id.startsWith("ref-")?Number(id.slice(4)):undefined),zh);
  const [guide,setGuide]=useState<number>();
  const [lines,setLines]=useState<Line[]>([]);
  useEffect(()=>{
    const container=host.current!;
    const fields=Array.from(container.querySelectorAll<HTMLElement>("[data-unit]"));
    let frame=0;
    function measure() {
      const origin=(container.querySelector<SVGSVGElement>("svg.dependency-lines")??container).getBoundingClientRect();
      const xPos=(p:number)=>rtl?origin.right-p:p-origin.left;
      const boxes=fields.map(el=>{
        const grip=el.closest(".phrase-row,.paper-row")!.querySelector<HTMLElement>(".grip")!.getBoundingClientRect();
        const rect=el.getBoundingClientRect();
        const textStart=xPos(rtl?rect.right:rect.left)+parseFloat(getComputedStyle(el).paddingInlineStart);
        return {id:el.dataset.unit!,textStart,x:xPos((grip.left+grip.right)/2),
          top:rect.top-origin.top,bottom:rect.bottom-origin.top,mid:(grip.top+grip.bottom)/2-origin.top};
      });
      const index=new Map(boxes.map((b,i)=>[b.id,i]));
      const paths:Line[]=[];
      const folded=new Set(analysis.units.filter(u=>u.decoration?.hidden).map(u=>u.id));
      const visible=(a:string,b:string)=>!folded.has(a)&&!folded.has(b);
      const links=analysis.links.filter(l=>visible(l.childId,l.parentId));
      const layout=tree?branches(boxes,links,selected):undefined;
      const floor=Math.min(...boxes.map(b=>b.x))-28;
      const edge=container.querySelector<HTMLElement>(".phrase-body")?.getBoundingClientRect();
      const start=edge?xPos(rtl?edge.right:edge.left)+4:floor;
      const separate=individual?individualArrows(boxes,links,start,reading):undefined;
      const references=connections(analysis).filter(r=>visible(r.from.id,r.to.id));
      const shared=new Set<number>();
      const split=new Set<string>();
      if(reading&&container.dataset.lines!=="none"&&container.dataset.lines!=="references"){
        for(const ref of references){
          const j=index.get(ref.to.id)!,from=index.get(ref.from.id)!;
          for(const link of links){
            if(link.parentId!==ref.to.id||link.anchor?.start!==ref.to.start||link.anchor.end!==ref.to.end)continue;
            if(Math.sign(index.get(link.childId)!-j)!==Math.sign(from-j))continue;
            shared.add(ref.index);split.add(link.childId);
          }
        }
      }
      const located=(i:number,pin?:Anchor)=>findAnchor(fields[i],pin?visualPin(analysis.units[i].decoration?.tabs,pin):undefined,rtl);
      const anchors=new Map<string,ReturnType<typeof findAnchor>>();
      const pins=new Map<string,{end:number;wrapped:boolean}>();
      for(const {childId,parentId,anchor} of links){
        if(!anchor)continue;
        const j=index.get(parentId);
        if(j===undefined)continue;
        const b=boxes[j];
        const hit=located(j,anchor);
        anchors.set(childId,hit);
        const distance=!hit?0:index.get(childId)!<j?hit.rect.top-origin.top-b.top:b.bottom-(hit.rect.bottom-origin.top);
        pins.set(childId,{end:hit?jointTip(xPos(hit.x),hit.rect.width,split.has(childId),"word"):b.x+21,wrapped:distance>parseFloat(getComputedStyle(fields[j]).lineHeight)*0.8});
      }
      const pinTracks=separate?wordTracks(boxes,links,separate,pins,start):undefined;
      const routing=routes(links.map(link=>{
        const row=index.get(link.childId)!,target=index.get(link.parentId)!;
        const inner=boxes.slice(Math.min(row,target)+1,Math.max(row,target));
        const maxX=Math.min(boxes[row]?.x??0,...inner.map(b=>b.x-18));
        return {id:link.childId,parent:link.parentId,row,target,maxX,pin:!!link.anchor};
      }),floor);
      for(const {childId,parentId,arrow,anchor,style} of links){
        const i=index.get(childId)!, j=index.get(parentId)!;
        const a=boxes[i], b=boxes[j];
        if(!a||!b) continue;
        const kind=arrow??"phrase";
        const single=separate?.get(childId);
        if(single){
          paths.push({style,id:childId,path:single.path,tip:single.tip,individual:true,
            priority:childId===selected?2:parentId===selected?1:0,kind});
          continue;
        }
        const branch=layout?.get(childId);
        if(branch){
          paths.push({style,id:childId,path:branch.path,tip:branch.tip,branch,
            priority:childId===selected?2:parentId===selected?1:0,kind});
          continue;
        }
        const sign=j>i?1:-1;
        const hit=anchor?anchors.get(childId):located(j);
        const from=a.mid+sign*10;
        const lane=routing.get(childId)!;
        const end=pins.get(childId)?.end??((hit?xPos(hit.x):b.x+21)+lane.offset);
        const top=hit?hit.rect.top-origin.top:b.top;
        const bottom=hit?hit.rect.bottom-origin.top:b.bottom;
        const to=anchor ? (sign>0 ? top-4 : bottom+4) :
          (sign>0 ? Math.min(top-4,b.top+4) : Math.max(bottom+4,b.bottom-4));
        const start=Math.min(i,j),stop=Math.max(i,j);
        const interior=boxes.slice(start+1,stop);
        const x=pinTracks?.get(childId)??lane.x;
        const y=(sign>0?b.top:b.bottom)-sign*6;
        const move=sign>0?a.bottom+4:a.top-4;
        let path="M "+a.x+" "+from;
        if(Math.abs(x-a.x)>1){
          const r=Math.min(6,(a.x-x)/2);
          path+=" V "+(move-sign*r)+" Q "+a.x+" "+move+" "+(a.x-r)+" "+move+" H "+(x+r)+" Q "+x+" "+move+" "+x+" "+(move+sign*r);
        }
        const tipBase=to-sign*8;
        const outer=sign>0?Math.min(y,tipBase-sign*5):Math.max(y,tipBase-sign*5);
        const bend=Math.min(8,Math.abs(end-x)/2,Math.abs(tipBase-outer));
        const sx=Math.sign(end-x);
        const innerLine=pins.get(childId)?.wrapped;
        if (innerLine) {
          // Route through the empty side margin, then approach in the extra
          // line spacing. Never draw a diagonal over a wrapped verse.
          const side=Math.min(x,b.x-16);
          const gap=tipBase-sign*3;
          const bend=Math.min(7,(a.x-side)/2);
          path="M "+a.x+" "+from+" V "+(move-sign*bend)+" Q "+a.x+" "+move+" "+(a.x-bend)+" "+move+
            " H "+(side+bend)+" Q "+side+" "+move+" "+side+" "+(move+sign*bend)+
            " V "+(gap-sign*6)+" Q "+side+" "+gap+" "+(side+6)+" "+gap+
            " H "+(end-4)+" Q "+end+" "+gap+" "+end+" "+tipBase;
        } else if(kind==="relative" && !interior.length) {
          path+=" C "+a.x+" "+outer+" "+end+" "+outer+" "+end+" "+tipBase;
        } else {
          path+=" V "+(outer-sign*bend)+" Q "+x+" "+outer+" "+(x+sx*bend)+" "+outer+
            " H "+(end-sx*bend)+" Q "+end+" "+outer+" "+end+" "+(outer+sign*bend)+" V "+tipBase;
        }
        const tip="M "+end+" "+to+" l -4.7 "+(-sign*9)+" h 9.4 Z";
        const mark=anchor&&hit?"M "+xPos(hit.rect.left)+" "+(to+sign*2)+" H "+xPos(hit.rect.right):undefined;
        paths.push({style,id:childId,path,tip,mark,priority:childId===selected?2:parentId===selected?1:0,kind});
      }
      const rails=links.flatMap(l=>{
        const x=separate?.get(l.childId)?.x??pinTracks?.get(l.childId);
        const i=index.get(l.childId),j=index.get(l.parentId);
        return x===undefined||i===undefined||j===undefined?[]:[{x,lo:Math.min(i,j),hi:Math.max(i,j),i}];
      });
      const moving=fields.findIndex(el=>el.closest(".phrase-row")?.querySelector(".drag-readout"));
      setGuide(moving<0?undefined:boxes[moving].x);
      for(const ref of references) {
        const i=index.get(ref.from.id)!, j=index.get(ref.to.id)!;
        const a=located(i,ref.from), b=located(j,ref.to);
        if(!a || !b)continue;
        const hit=(r:typeof a)=>({x:xPos(r.x),top:r.rect.top-origin.top,bottom:r.rect.bottom-origin.top});
        const lo=Math.min(i,j),hi=Math.max(i,j);
        const side=Math.min(...boxes.slice(lo,hi+1).filter(box=>!folded.has(box.id)).map(box=>box.x))-16;
        const outside=(k:number,r:typeof a,below:boolean)=>{
          const height=parseFloat(getComputedStyle(fields[k]).lineHeight);
          return (below ? boxes[k].bottom-hit(r).bottom : hit(r).top-boxes[k].top) < height*.8;
        };
        const close=Math.abs(i-j)===1 && outside(i,a,j>i) && outside(j,b,i>j);
        const mid=boxes.slice(lo+1,hi).filter(box=>!folded.has(box.id));
        const cap=reading&&mid.length&&outside(i,a,j>i)&&outside(j,b,i>j)
          ?Math.max(start,Math.min(...mid.map(row=>row.x))-27):side;
        const around=penLane(lo,hi,start,cap,rails);
        if(!close&&lo<hi)rails.push({x:around,lo,hi,i});
        const dest=hit(b);
        dest.x=jointTip(dest.x,b.rect.width,shared.has(ref.index),"reference");
        const geometry=wordCurve(hit(a),dest,around,close);
        const priority=ref.from.id===selected?2:ref.to.id===selected?1:0;
        paths.push({...geometry,refIndex:ref.index,style:analysis.references![ref.index].style,priority,kind:"relative",id:"ref-"+ref.index});
      }
      // Use measured text, handles and the final lanes. A label never
      // changes the stored offsets or the width of the scripture field.
      // Only trim the overlapping edge of the grip. Keep its center and
      // the full target on rows without a neighboring arrow.
      if(!reading)for(const [i,field] of fields.entries()){
        const row=field.closest<HTMLElement>(".phrase-row");
        if(!row)continue;
        const near=rails.some(r=>r.lo<i&&i<r.hi&&r.x>=boxes[i].x+9&&r.x<=boxes[i].x+16);
        row.toggleAttribute("data-near-line",near);
      }
      const placements=reading?[]:fields.flatMap((el,i)=>{
        const row=el.closest<HTMLElement>(".phrase-row")!;
        const label=row.querySelector<HTMLElement>(".map-relation");
        if(!label)return [];
        const grip=boxes[i].x, id=boxes[i].id;
        const mark=label.querySelector("bdi")!;
        const letters=document.createRange();
        letters.selectNodeContents(mark);
        const ink=Array.from(letters.getClientRects());
        const width=ink.length===1?Math.ceil(ink[0].width):0;
        const shadow=el.parentElement!.querySelector(".word-shadow");
        const range=document.createRange();
        if(shadow)range.selectNodeContents(shadow);
        const runs=shadow?Array.from(range.getClientRects()):[];
        const after=runs.length===1?xPos(rtl?runs[0].left:runs[0].right):undefined;
        const rect=el.getBoundingClientRect(),outer=row.getBoundingClientRect();
        const shaft=separate?.get(id)?.x??pinTracks?.get(id);
        const spot=labelSpot({grip,width,floor:start,after,shaft,word:pins.has(id),
          limit:xPos(rtl?rect.left:rect.right),rails:rails.filter(r=>r.i!==i&&r.lo<=i&&r.hi>=i).map(r=>r.x)});
        return [{label,spot,offset:xPos(rtl?outer.right:outer.left)}];
      });
      for(const {label,spot,offset} of placements){
        label.dataset.spot=spot?.position??"side";
        label.style.setProperty("--label-x",(spot?spot.x-offset:0)+"px");
      }
      setLines(paths.sort((a,b)=>a.priority-b.priority));
    }
    const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(measure);};
    const observer=new ResizeObserver(schedule);
    observer.observe(container);
    fields.forEach(r=>observer.observe(r));
    document.fonts.addEventListener("loadingdone",schedule);
    schedule();
    return ()=>{cancelAnimationFrame(frame);observer.disconnect();document.fonts.removeEventListener("loadingdone",schedule);};
  },[host,analysis,selected,rtl,refresh,tree,individual,reading]);
  const branch=new Set<string>();
  const parents=new Map(analysis.links.map(l=>[l.childId,l.parentId]));
  let next=selected;
  while(parents.has(next)&&!branch.has(next)){branch.add(next);next=parents.get(next)!;}
  return <svg className="dependency-lines" data-dragging={aim.dragging} aria-hidden="true" data-rtl={rtl}>
    {guide!==undefined&&<line className="indent-guide" x1={guide} x2={guide} y1="0" y2="100%"/>}
    {lines.map(line=><g key={line.id} data-from={line.id} data-individual={line.individual} data-tree={!!line.branch} data-reference={!!line.point} data-branch={line.priority>0||branch.has(line.id)} data-priority={line.priority} data-kind={line.kind}
      style={line.style?.color?{"--arrow":line.style.color} as CSSProperties:undefined}
      data-pattern={line.style?.pattern} data-weight={line.style?.weight}>
      {line.branch ? <>
        <path className="route stem" d={line.branch.stem} data-lit={line.branch.lit}/>
        <path className="route arm" d={line.path} data-lit={line.branch.active}/>
        {line.branch.dot&&<circle className="arrow-tip" cx={line.branch.dot.x} cy={line.branch.dot.y} r="2.6" data-lit={line.branch.lit}/>}
      </> : <>
        <path className="word-halo" d={line.path}/>
        <path className="route" d={line.path}/>
      </>}
      {line.tip&&<path className="arrow-tip" d={line.tip} data-lit={line.branch?.lit}/>}
      {line.refIndex!==undefined&&pick&&<path className="pick-line ref-pick" d={line.path+" "+line.tip}
        {...aim.handlers(line.id)}>
        <title>{zh?"单击改样式，拖到词上改终点":"Click to style, drag to another word"}</title>
      </path>}
      {(line.individual||line.kind==="word")&&pick&&<path className="pick-line" d={line.path+" "+line.tip} {...aim.handlers(line.id)}>
        <title>{aim.help}</title>
      </path>}
      {line.point && <circle cx={line.point.x} cy={line.point.y} r="2.4" className="arrow-tip"/>}
      {line.point&&pick&&<path className="ref-origin" d={"M "+line.point.x+" "+line.point.y+" h 0.01"}
        {...aim.handlers(line.id,"from")}><title>{zh?"拖动圆点改起点":"Drag this dot to move the start"}</title></path>}
      {line.mark && <path className="pin-line" d={line.mark}/>}
    </g>)}
    {aim.overlay}
  </svg>;
}
