import { useEffect, useRef, useState } from "react";
import { available, books, credits, lookup, readBook, sourceFor, type Book } from "../scripture/library.ts";
import { citation, editionName, verseNumber, type Reading } from "../core/scripture.ts";
import type { Source } from "../core/model.ts";
import { maxText,maxUnits,type Language } from "../core/phrases.ts";

const copy = {
  zh: {
    demo:"查看缩进示例",title:"选择经文", book:"书卷", chapter:"章", from:"起始节", end:"结束节", to:"至",  endChapter:"结束章",
    where:"快速定位", hint:"罗 9:30–10:13", go:"定位", help:"点一下选起始节，再点一下选结束节。", all:"选整章",
    begin:"开始切分", count:"段经文", loading:"正在读取本地经文…", error:"当前浏览器无法读取内置经文，请使用新版浏览器。",
    invalid:"请核对当前版本的书卷和节号。", license:"经文来源与许可", cross:"各版本沿用各自的节号，合节一并选取。",
    parts:"每节先排成一行，进入后可以继续切分。", cut:"所选范围较长，请缩小范围后再开始。",
    zh:"新标点和合本", he:"希伯来文旧约", el:"希腊文新约", en:"世界英文圣经",
    offline:"内置经文 · 离线可用",  prev:"上一章",next:"下一章",preview:"经文预览",
  },
  en: {
    demo:"View layout example",title:"Select a passage",book:"Book",chapter:"Chapter",from:"First verse",end:"Last verse",to:"to",endChapter:"End chapter",
    where:"Go to reference",hint:"Rom 9:30–10:13",go:"Go",help:"Choose the first verse, then the last.",all:"Select chapter",
    begin:"Start phrasing",count:"entries",loading:"Reading offline text…",error:"Unable to load the text. Use a current browser.",
    invalid:"Check the book and verse numbers in this edition.",license:"Text sources and licenses",cross:"Verse numbering follows each edition. Combined verses stay together.",
    parts:"Start with one row per verse. Split further in the editor.",cut:"Please select a shorter passage.",
    zh:"Chinese Union Version",he:"Hebrew Old Testament",el:"Greek New Testament",en:"World English Bible",
    offline:"Offline library",prev:"Previous chapter",next:"Next chapter",preview:"Passage preview",
  },
};
type Options = { ui:"zh"|"en"; busy:boolean; demo:()=>void; logicDemo:()=>void; parallelDemo:()=>void; begin:(title:string,source:Source)=>void };
type Location = {book:string;c:number;v:number;toC:number;toV:number};
const versions = ["zh","he","el","en"] as const;
const fallback = (book:string,c=1):Location=>({book,c,v:1,toC:c,toV:book==="PSA"&&c===117?2:3});
function covers(v: Reading, n: number) {
  return v.ref.verse <= n && (v.ref.part ? +v.ref.part.slice(1) : v.ref.verse) >= n;
}
export function PassagePicker({ui,busy,begin,demo,logicDemo,parallelDemo}:Options) {
  const t=copy[ui];
  const [lang,setLang]=useState<Language>("zh");
  const [target,setTarget]=useState(fallback("GEN"));
  const [loaded,setLoaded]=useState<{key:string;data:Book}>();
  const [query,setQuery]=useState("");
  const [anchor,setAnchor]=useState<number|null>(null);
  const [error,setError]=useState(false);
  const [miss,setMiss]=useState(false);
  const list=useRef<HTMLDivElement>(null);
  const key=lang+target.book;
  const book=target.book;
  const data=loaded?.key===key?loaded.data:undefined;
  const options=available(lang);
  useEffect(()=>{
    let live=true;
    setError(false);
    readBook(lang,book).then(value=>{ if(live)setLoaded({key,data:value}); },
      ()=>{if(live)setError(true);});
    return ()=>{live=false;};
  },[book,key,lang]);
  const {c,v,toC,toV}=target;
  const first=data?.[c-1]?.find(r=>covers(r,v));
  const last=data?.[toC-1]?.find(r=>covers(r,toV));
  const valid=first && last && (toC>c || (toC===c && first.ref.verse<=last.ref.verse));
  const passage=valid ? data!.slice(c-1,toC).flat().filter(r=>
    (r.ref.chapter>c || r.ref.verse>=first.ref.verse) && (r.ref.chapter<toC || r.ref.verse<=last.ref.verse)): [];
  const title=valid?books[book][ui]+" "+citation(first.ref,last.ref):"";
  const large=passage.length>maxUnits || passage.reduce((total,r)=>total+r.text.length,0)>maxText;
  const preview=data?.slice(c-1,large||!valid?c:toC).flat()??[];
  const chosen=new Set(passage);
  useEffect(()=>{
    if(!list.current || !first)return;
    const item=list.current.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (item && anchor===null) list.current.scrollTop=Math.max(0,item.offsetTop-55);
  },[key,c,first,anchor]);
  function pick(next:Location) {
    setAnchor(null);setMiss(false);setTarget(next);
  }
  function switchVersion(id:Language) {
    if(lang===id)return;
    const same=available(id).includes(book);
    setLang(id);
    pick(same?target:fallback(id==="el"?"JHN":"GEN"));
  }
  function changeVerse(r: Reading) {
    const ch=r.ref.chapter;
    const n=r.ref.verse;
    if(anchor===null||c!==ch){
      setAnchor(n);setTarget({book,c:ch,v:n,toC:ch,toV:n});
    }else pick({book,c:ch,v:Math.min(anchor,n),toC:ch,toV:Math.max(anchor,n)});
  }
  const verseOptions=(entries:Reading[])=>entries.map(r=>
    <option key={r.ref.verse} value={r.ref.verse}>{verseNumber(r.ref)}</option>);
  const chapterOptions=(start:number)=>data?.map((_,i)=>i+1>=start&&<option key={i+1} value={i+1}>{i+1}</option>);
  const name=books[book][ui];
  return <main className="library">
    <div className="shelf">
      <div className="lib-title"><h1>{t.title}</h1><span>{t.offline}</span><div className="spacer"/><button disabled={busy} onClick={demo}>{t.demo} ↗</button>
        <button className="logic-demo" disabled={busy} onClick={logicDemo}>{ui==="zh"?"逻辑分析示例":"Logic example"} ↗</button>
        <button className="parallel-demo" disabled={busy} onClick={parallelDemo}>{ui==="zh"?"三栏对照示例":"Parallel example"} ↗</button></div>
      <div className="editions" role="group" aria-label={t.title}>
        {versions.map(id=><button key={id} aria-pressed={id===lang} onClick={()=>{switchVersion(id);}}>
          <b>{editionName(id)}</b><span>{t[id]}</span></button>)}
      </div>
      <div className="reader">
        <section className="navigator">
          <form onSubmit={e=>{
            e.preventDefault();const value=lookup(query,lang);
            setMiss(!value);if(value)pick(value);
          }}>
            <label htmlFor="ref-search">{t.where}</label>
            <div><input id="ref-search" placeholder={t.hint} autoComplete="off" maxLength={90} value={query}
              onChange={e=>{setQuery(e.target.value);setMiss(false);}}/>
              <button type="submit">{t.go}</button></div>
          </form>
          <label>{t.book}
            <select value={book} onChange={e=>{pick(fallback(e.target.value));setMiss(false);}}>
              {options.map(b=><option key={b} value={b}>{books[b][ui]}</option>)}
            </select>
          </label>
          {data && <>
            <div className="pick-range">
              <label>{t.chapter}<select value={data[c-1]?c:""} onChange={e=>{pick(fallback(book,+e.target.value));setMiss(false);}}>
                {!data[c-1]&&<option value="">—</option>}{chapterOptions(1)}</select></label>
              <label>{t.from}<select value={first?.ref.verse??""} onChange={e=>{
                const n=+e.target.value;pick({...target,v:n,toV:toC===c && toV<n?n:toV});setMiss(false);
              }}>{!first&&<option value="">—</option>}{verseOptions(data[c-1]??[])}</select></label>
              <span>{t.to}</span>
              <label>{t.endChapter}<select value={data[toC-1]&&toC>=c?toC:""} onChange={e=>{
                const end=+e.target.value;pick({...target,toC:end,toV:end===c?v:data[end-1][0].ref.verse});setMiss(false);
              }}>{(!data[toC-1]||toC<c)&&<option value="">—</option>}{chapterOptions(c)}</select></label>
              <label>{t.end}<select value={valid ? last.ref.verse : ""} onChange={e=>{pick({...target,toV:+e.target.value});setMiss(false);}}>
                {(!last || !valid)&&<option value="">—</option>}{verseOptions((data[toC-1]??[]).filter(r=>toC!==c||r.ref.verse>=(first?.ref.verse??1)))}</select></label>
            </div>
            <div className="chapter-grid" aria-label={t.chapter}>
              {data.map((_,i)=><button key={i} aria-pressed={i+1===c} onClick={()=>{pick(fallback(book,i+1));setMiss(false);}}>{i+1}</button>)}
            </div>
          </>}
          <p>{t.cross}</p>
          <details><summary>{t.license}</summary><p>{credits[lang]}</p></details>
        </section>
        <section className="preview" aria-label={t.preview}>
          <div className="preview-head">
            <h2>{name} {c}{toC>c&&!large?"–"+toC:""}</h2>
            <div className="spacer"/>
            <button disabled={!data?.[c-1]} onClick={()=>{
              const ch=data![c-1];pick({book,c,v:ch[0].ref.verse,toC:c,toV:ch[ch.length-1].ref.verse});setMiss(false);
            }}>{t.all}</button>
            <button aria-label={t.prev} title={t.prev} disabled={c<=1} onClick={()=>pick(fallback(book,c-1))}>‹</button>
            <button aria-label={t.next} title={t.next} disabled={!data?.[c]} onClick={()=>pick(fallback(book,c+1))}>›</button>
          </div>
          <p className="preview-help">{t.help}</p>
          {error?<p role="alert">{t.error}</p>:!data?<p>{t.loading}</p>:null}
          <div ref={list} className="verse-list">
            {preview.map(r=><button className="verse" key={r.ref.chapter+"."+r.ref.verse}
              aria-pressed={chosen.has(r)} onClick={()=>{setMiss(false);changeVerse(r);}}>
              <span dir="ltr">{toC===c?"":r.ref.chapter+":"}{verseNumber(r.ref)}</span>
              <bdi dir={lang==="he"?"rtl":"ltr"} lang={lang}>{r.text}</bdi>
            </button>)}
          </div>
          <div className="reading-selection">
            <div aria-live="polite"><b>{title} {title&&" · "+editionName(lang)}</b>
              <p className={large||miss||!valid?"error":""}>{large?t.cut:miss||(data&&!valid)?t.invalid:valid?passage.length+" "+t.count+" · "+t.parts:""}</p>
            </div>
            <button className="primary" disabled={!valid||busy||large||miss}
              onClick={()=>begin(title,sourceFor(lang,passage))}>{t.begin} <span aria-hidden="true">→</span></button>
          </div>
        </section>
      </div>
    </div>
  </main>;
}
