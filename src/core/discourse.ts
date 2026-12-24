import {afterDivide,afterJoin,editParallel,type ParallelOp} from "./parallel.ts";
import {check,type LogicAnalysis,type LogicNode,type Relation,type Role} from "./model.ts";
import {coordinate,fits} from "./relations.ts";
import {combine,partition} from "./spans.ts";
import {maxUnits,separator,sliceUnit,type PhraseProject} from "./phrases.ts";
import {serializeDocument} from "./project.ts";
import type {Editor} from "./editor.ts";

export type Group=Extract<LogicNode,{kind:"group"}>;
export type Command=ParallelOp|LogicCommand;
type LogicCommand=
  | {type:"group"; first:number; last:number}
  | {type:"ungroup"; id:string}
  | {type:"relation"; id:string; value:Relation|null; main?:number}
  | {type:"summary"; text:string}
  | {type:"note"; id:string; text:string}
  | {type:"divide"; id:string; offset:number}
  | {type:"join"; id:string};

export function logicOf(project:PhraseProject):LogicAnalysis {
  const [phrase,logic]=project.analyses;
  if(logic)return logic;
  return {id:phrase.id==="logic"?"discourse":"logic",kind:"logic",baseSourceId:phrase.baseSourceId,alignments:[],
    units:phrase.units.map(({id,spans})=>({id,spans})),
    roots:phrase.units.map(u=>u.id),
    nodes:phrase.units.map(({id})=>({id,kind:"unit",unitId:id}))};
}

export type Interval={first:number;last:number;parent?:string;role?:Role};
export function outline(a:LogicAnalysis) {
  const nodes=new Map(a.nodes.map(n=>[n.id,n]));
  const spans=new Map<string,Interval>();
  const groups:Group[]=[];
  let i=0;
  function visit(id:string,parent?:string,role?:Role){
    const node=nodes.get(id)!;
    const first=i;
    if(node.kind==="unit")i++;
    else {
      groups.push(node);
      for(const c of node.children)visit(c.nodeId,id,c.role);
    }
    spans.set(id,{first,last:i-1,parent,role});
  }
  a.roots.forEach(id=>visit(id));
  return {spans,groups,nodes};
}

// Only replace complete consecutive siblings. A selection may start on the
// first leaf of a nested group, but never cross one of its open boundaries.
export function selection(a:LogicAnalysis,first:number,last:number) {
  check(Number.isInteger(first)&&Number.isInteger(last)&&first>=0&&last<a.units.length&&first<last,"range");
  const {spans,groups}=outline(a);
  const levels:{owner?:Group;ids:string[]}[]=[{ids:a.roots},
    ...groups.map(owner=>({owner,ids:owner.children.map(c=>c.nodeId)}))];
  for(const {owner,ids} of levels){
    const start=ids.findIndex(id=>spans.get(id)!.first===first);
    const end=ids.findIndex(id=>spans.get(id)!.last===last);
    if(start<0 || end<=start)continue;
    check(!owner || end-start+1!==ids.length,"range");
    check(!owner || !owner.relationId || coordinate(owner.relationId),"grouped");
    return {owner,start,items:ids.slice(start,end+1)};
  }
  check(false,"range");
}

function roles(value:Relation|null,count:number,main:number):Role[]{
  check(fits(value,count),"arity");
  check(Number.isInteger(main)&&main>=0&&main<count,"arity");
  return Array.from({length:count},(_,i)=>!value?"unassigned":coordinate(value)?"peer":
    (value==="bilateral"?i!==1:i===main)?"nucleus":"dependent");
}

function change(project:PhraseProject,a:LogicAnalysis,op:LogicCommand){
  const {nodes,spans}=outline(a);
  function group(id:string){
    const g=nodes.get(id);
    check(g?.kind==="group","reference");
    return g;
  }
  function fresh(prefix:string){
    let i=1;
    while(nodes.has(prefix+i))i++;
    return prefix+i;
  }
  function replace(parent:string|undefined,start:number,count:number,ids:string[]){
    if(!parent){a.roots.splice(start,count,...ids);return;}
    const g=group(parent);
    if(count===1 && ids.length===1){g.children[start].nodeId=ids[0];return;}
    check(!g.relationId || coordinate(g.relationId),"grouped");
    const role:Role=g.relationId?"peer":"unassigned";
    g.children.splice(start,count,...ids.map(nodeId=>({nodeId,role})));
  }
  function location(id:string){
    const item=spans.get(id);
    check(item,"reference");
    const parent=item.parent;
    const ids=parent?group(parent).children.map(c=>c.nodeId):a.roots;
    return {parent,ids,pos:ids.indexOf(id)};
  }
  if(op.type==="summary"){
    if(op.text)a.summary=op.text;else delete a.summary;
    return;
  }
  if(op.type==="group"){
    const {owner,start,items}=selection(a,op.first,op.last);
    const id=fresh("g");
    replace(owner?.id,start,items.length,[id]);
    a.nodes.push({kind:"group",id,relationId:null,children:items.map(nodeId=>({nodeId,role:"unassigned"}))});
    return id;
  }
  if(op.type==="relation"){
    const g=group(op.id);
    const main=op.main??Math.max(0,g.children.findIndex(c=>c.role==="nucleus"));
    const next=roles(op.value,g.children.length,main);
    g.relationId=op.value;
    g.children.forEach((c,i)=>{c.role=next[i];});
    return g.id;
  }
  if(op.type==="note"){
    const g=group(op.id);
    if(op.text)g.note=op.text;else delete g.note;
    return g.id;
  }
  const {parent,ids,pos}=location(op.id);
  if(op.type==="ungroup"){
    const g=group(op.id);
    replace(parent,pos,1,g.children.map(c=>c.nodeId));
    a.nodes=a.nodes.filter(n=>n.id!==op.id);
    return parent;
  }
  const i=a.units.findIndex(u=>u.id===op.id);
  check(i>=0,"reference");
  const u=a.units[i];
  if(op.type==="divide"){
    check(a.units.length<maxUnits,"limit");
    check(Number.isInteger(op.offset)&&op.offset>0&&op.offset<sliceUnit(project,u).length,"boundary");
    const {left,right}=partition(u.spans,op.offset,separator(project).length);
    check(left.length&&right.length,"boundary");
    const id=fresh("u");
    afterDivide(a,u.id,id);
    a.units.splice(i,1,{id:u.id,spans:left},{id,spans:right});
    a.nodes.push({kind:"unit",id,unitId:id});
    if(!parent){replace(undefined,pos,1,[u.id,id]);return id;}
    // A split inside a group keeps the former role on the new pair.
    const pair=fresh("g");
    replace(parent,pos,1,[pair]);
    a.nodes.push({kind:"group",id:pair,relationId:null,children:[u.id,id].map(nodeId=>({nodeId,role:"unassigned"}))});
    return id;
  }
  const right=a.units[i+1];
  check(right,"boundary");
  check(ids[pos+1]===right.id,"grouped");
  if(parent){
    const g=group(parent);
    check(g.relationId===null,"grouped");
    if(g.children.length===2){
      check(!g.note,"grouped");
      const outer=location(g.id);
      replace(outer.parent,outer.pos,1,[u.id]);
      a.nodes=a.nodes.filter(n=>n.id!==parent);
    }else replace(parent,pos,2,[u.id]);
  }else replace(undefined,pos,2,[u.id]);
  afterJoin(a,u.id,right.id);
  a.units.splice(i,2,{id:u.id,spans:combine(u.spans,right)});
  a.nodes=a.nodes.filter(n=>n.id!==right.id);
  return u.id;
}

export function logicalEdit(e:Editor,op:Command){
  const before=logicOf(e.project);
  const a=structuredClone(before);
  let sources=e.project.sources,focus:string|undefined;
  if(op.type==="addColumn"||op.type==="removeColumn"||op.type==="splitCell"||op.type==="joinCells"||op.type==="confirmCell")
    sources=editParallel(sources,a,op);
  else focus=change(e.project,a,op);
  if(JSON.stringify(before)===JSON.stringify(a))return {editor:e,focus};
  const project:PhraseProject={...e.project,sources,analyses:[e.project.analyses[0],a],updatedAt:new Date().toISOString()};
  serializeDocument(project);
  const past=[...e.past.slice(-99),{project:e.project,selected:e.selected}];
  const editor:Editor={project,past,selected:e.selected,future:[]};
  return {editor,focus};
}
