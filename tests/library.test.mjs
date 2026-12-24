import test from "node:test";
import assert from "node:assert/strict";
import { available, lookup, readBook, sourceFor, editions } from "../src/scripture/library.ts";
import { example } from "../src/scripture/example.ts";
import { fromVerses, citation } from "../src/core/scripture.ts";
import { ancestry, sliceUnit } from "../src/core/phrases.ts";
import { edit,startEditor,travel } from "../src/core/editor.ts";
import { parseDocument,serializeDocument } from "../src/core/project.ts";
const reopen = p => parseDocument(serializeDocument(p));
for (const [lang,n,c,v] of [["zh",66,1189,31021],["he",39,929,23213],["el",27,260,7939],["en",66,1189,31098]]) {
  test(lang+" offline book catalog and every verse",async()=>{
    const ids=available(lang);
    assert.equal(ids.length,n);
    let chapters=0,entries=0;
    for (const book of ids){
      const data=await readBook(lang,book);
      chapters+=data.length;
      for (const [i,verses] of data.entries()) {
        let last=0;
        for (const {ref,text} of verses){
          assert.equal(ref.book,book);assert.equal(ref.chapter,i+1);
          assert(ref.verse>last);last=ref.part?+ref.part.slice(1):ref.verse;
          assert(text.trim());assert(!text.includes("\uFFFD"));entries++;
        }
      }
    }
    assert.equal(chapters,c);assert.equal(entries,v);assert.equal(entries,editions[lang].entries);
  });
  test(lang+" merge across verses, split again and undo without losing refs",async()=>{
    const verses=(await readBook(lang,lang==="el"?"JHN":"GEN"))[0].slice(0,3);
    const p=fromVerses("Test",sourceFor(lang,verses),"test");
    assert.deepEqual(reopen(p),p);
    const merged=edit(startEditor(p),{type:"merge"});
    assert.deepEqual(reopen(merged.project),merged.project);
    const restored=edit(merged,{type:"split",offset:verses[0].text.length});
    assert.deepEqual(restored.project.analyses,p.analyses);
    assert.deepEqual(travel(restored,"undo").project,merged.project);
    assert.equal(sliceUnit(p,p.analyses[0].units[0]),verses[0].text);
  });
}
test("a mixed Hebrew selection preserves vowel points and rejects mid-cluster split",async()=>{
  const verses=(await readBook("he","GEN"))[0].slice(0,2);
  const e=startEditor(fromVerses("GEN 1",sourceFor("he",verses),"t"));
  assert.match(verses[0].text,/\u0590|[\u0591-\u05af]/u);
  assert.throws(()=>edit(e,{type:"split",offset:1}),{code:"boundary"});
});
test("Chinese combined verses are labelled and preserved",async()=>{
  const v=(await readBook("zh","GEN"))[23].find(r=>r.ref.verse===29);
  assert.equal(citation(v.ref,v.ref),"24:29–30");
  const p=fromVerses("创",sourceFor("zh",[v]),"gen");
  assert.deepEqual(reopen(p),p);
});
test("cross-chapter selection and quick lookup",async()=>{
  assert.deepEqual(lookup("罗 9:30–10:13","zh"),{book:"ROM",c:9,v:30,toC:10,toV:13});
  assert.equal(lookup("罗马书 9：30-10:13","he"),null);
  assert.equal(lookup("1 John 1:1","el").book,"1JN");
  const text=await readBook("zh","ROM");
  const p=fromVerses("罗",sourceFor("zh",[...text[8].slice(29),...text[9].slice(0,13)]),"t");
  assert.deepEqual(reopen(p),p);
  p.sources[0].verses[1].ref.book="MAT";
  assert.throws(()=>reopen(p),{code:"reference"});
});
test("SBL copy includes citation and does not renumber gaps",async()=>{
  const ch=(await readBook("el","MAT"))[16];
  const p=fromVerses("Ματθαῖος",sourceFor("el",ch),"t");
  assert.equal(ch[20].ref.verse,22);assert.match(p.sources[0].credit,/CC BY 4.0/);
  assert.deepEqual(reopen(p),p);
});
test("example has two levels, exact text and a blank edit history",async()=>{
  const e=await example("zh","test");
  const a=e.project.analyses[0];
  assert.equal(ancestry(a).depths.get(e.selected),2);
  assert.equal(e.past.length,0);
  assert.equal(a.units.map(u=>sliceUnit(e.project,u)).join(""),e.project.sources[0].verses.map(v=>v.text).join(""));
  assert.deepEqual(reopen(e.project),e.project);
});
