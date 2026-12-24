import { logicalEdit } from "../core/discourse.ts";
import type {Relation} from "../core/model.ts";
import { edit, startEditor } from "../core/editor.ts";
import { fromVerses } from "../core/scripture.ts";
import { readBook, sourceFor } from "./library.ts";

// A fixed layout demonstration only. Nothing is inferred about a user's passage.
export async function example(ui:"zh"|"en", id:string) {
  const verses = (await readBook("zh","EPH"))[1].filter(r=>r.ref.verse===8 || r.ref.verse===9);
  const name = ui==="zh" ? "以弗所书 2:8–9 · 缩进示例" : "Ephesians 2:8–9 · Layout example";
  let e = startEditor(fromVerses(name,sourceFor("zh",verses),id));
  for (const [verse, stops] of [[0,["，","；","，"]],[1,["，"]]] as const) {
    let rest = verses[verse].text;
    e = {...e,selected:"u"+(verse+1)};
    for(const mark of stops){
      const offset=rest.indexOf(mark)+1;
      e=edit(e,{type:"split",offset});
      rest=rest.slice(offset);
    }
  }
  const units=e.project.analyses[0].units;
  for(const [i,j] of [[1,0],[2,0],[3,2],[4,0],[5,4]]) {
    e=edit({...e,selected:units[i].id},{type:"attach",parent:units[j].id});
  }
  // This illustrative reference does not remove the third row's parent.
  const text=verses[0].text;
  const from=text.indexOf("这"), to=text.indexOf("得救");
  if(from>=0 && to>=0) e=edit(e,{type:"reference",edge:{
    from:{verseIndex:0,start:from,end:from+1},to:{verseIndex:0,start:to,end:to+2},
  }});
  const zh=ui==="zh";
  for (const [i,relation,category] of [
    [0,"",zh?"主句":"Main"],
    [1,zh?"方式":"Means",""],
    [3,zh?"解释":"Explanation",zh?"分句":"Clause"],
    [5,zh?"目的":"Purpose",""],
  ] as const) {
    e={...e,selected:units[i].id};
    if(relation)e=edit(e,{type:"mark",field:"relation",text:relation});
    if(category)e=edit(e,{type:"mark",field:"category",text:category});
  }
  e=edit({...e,selected:units[3].id},{type:"mark",field:"memo",text:zh?"“乃是”与上句怎样呼应？试着比较“出于自己”和“神所赐的”。":"How does the gift contrast with the preceding clause?"});
  e=edit(e,{type:"line",target:"parent",style:{color:"#3064bc",weight:"bold"}});
  if(e.project.analyses[0].references?.length)
    e=edit(e,{type:"line",target:0,style:{pattern:"dash"}});
  return {...startEditor(e.project),selected:units[3].id};
}

export async function logicExample(ui:"zh"|"en",id:string){
  const zh=ui==="zh";
  let e=await example(ui,id);
  e.project.title=zh?"以弗所书 2:8–9 · 逻辑示例":"Ephesians 2:8–9 · Logic example";
  function group(first:number,last:number,value:Relation,main:number){
    const joined=logicalEdit(e,{type:"group",first,last});
    e=logicalEdit(joined.editor,{type:"relation",id:joined.focus!,value,main}).editor;
    return joined.focus!;
  }
  group(0,1,"manner",0);
  group(2,3,"contrast",1);
  const purpose=group(4,5,"purpose",0);
  group(0,5,"series",0);
  e=logicalEdit(e,{type:"note",id:purpose,text:zh?"“免得”引出了怎样的目的？试比较“行为”和“自夸”的关系。":"What purpose does the final clause express?"}).editor;
  e=logicalEdit(e,{type:"summary",text:zh?"得救本乎恩，也因着信，叫人无可自夸。":"Salvation is by grace through faith, leaving no room for boasting."}).editor;
  return startEditor(e.project);
}

// Curated correspondence for the bundled Isaiah sample, not a rule for other texts.
export async function parallelExample(ui:"zh"|"en",id:string){
  const zh=ui==="zh";
  const [base,he,en]=await Promise.all((["zh","he","en"] as const).map(async lang=>
    sourceFor(lang,(await readBook(lang,"ISA"))[48].filter(v=>v.ref.verse>=4&&v.ref.verse<=6))));
  let e=startEditor(fromVerses(zh?"以赛亚书 49:4–6":"Isaiah 49:4–6",base,id));
  const change=(op:import("../core/discourse.ts").Command)=>{e=logicalEdit(e,op).editor;};
  const ids=["u1","u2","u3"];
  for(const [i,word] of ["然而","原来","我还要"].entries()){
    change({type:"divide",id:ids[i],offset:base.verses[i].text.indexOf(word)});
  }
  for(const [source,words] of [[he,["אָכֵן","וְאֶכָּבֵד","וּנְתַתִּ"]],[en,["yet surely","for I am honorable","I will also"]]] as const){
    change({type:"addColumn",source});
    words.forEach((word,i)=>change({type:"splitCell",unit:ids[i],lang:source.id,after:1,
      offset:source.verses[i].text.indexOf(word)}));
    for(const u of e.project.analyses[1]!.units)change({type:"confirmCell",unit:u.id,lang:source.id,confirmed:true});
  }
  for(const [i,value] of (["contrast","explanation","progression"] as const).entries()){
    const result=logicalEdit(e,{type:"group",first:i*2,last:i*2+1});
    e=result.editor;
    change({type:"relation",id:result.focus!,value,main:i===0?1:0});
  }
  change({type:"note",id:"g1",text:zh?"比较「然而」、אָכֵן 和 yet surely，仆人的目光转向了谁？":"Compare the turn marked by 然而, אָכֵן and yet surely."});
  return startEditor(e.project);
}
