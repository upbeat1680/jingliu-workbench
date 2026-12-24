
// Boundaries are always offsets into the exact source. The word segmenter
// preserves grapheme clusters and may group several CJK characters.
export function wordRuns(text:string,lang:string) {
  const it=new Intl.Segmenter(lang,{granularity:"word"});
  return Array.from(it.segment(text), ({segment,index,isWordLike}) => ({
    text:segment, start:index,end:index+segment.length,word:!!isWordLike,
  }));
}

// Direct hits are whole words, except in Chinese where every glyph is a
// possible starting point. Whitespace is never a destination.
export function actionRuns(text:string,lang:string) {
  const runs=lang==="zh" ? Array.from(new Intl.Segmenter(lang,{granularity:"grapheme"}).segment(text),
    ({segment,index})=>({start:index,end:index+segment.length,text:segment,word:/[\p{L}\p{N}]/u.test(segment)}))
    :wordRuns(text,lang);
  return runs.filter(run=>run.text.trim().length>0);
}
