import data from "./data.json" with { type: "json" };
import index from "./index.json" with { type: "json" };
import type { Language } from "../core/phrases.ts";
import type { Reading } from "../core/scripture.ts";
import type { Source } from "../core/model.ts";

export const books: Record<string, { zh: string; en: string; short: string }> = index.books;
export const bookIds = Object.keys(books);
export const editions = index.editions;
export const credits = {
  zh: "新标点和合本（简体） · Public Domain · https://ebible.org/details.php?id=cmn-cu89s",
  he: "Westminster Leningrad Codex · Public Domain · Open Scriptures Hebrew Bible Project · text only · https://ebible.org/details.php?id=hboWLC",
  el: "The Greek New Testament: SBL Edition (SBLGNT), Michael W. Holmes, ed. © 2010 Society of Biblical Literature and Logos Bible Software. CC BY 4.0 https://creativecommons.org/licenses/by/4.0/ · https://github.com/Faithlife/SBLGNT · https://ebible.org/details.php?id=grcsbl · VPL text, reformatted by verse without apparatus. Analysis and segmentation by user.",
  en: "World English Bible (Protestant) · Public Domain · World English Bible is a trademark of eBible.org · https://ebible.org/details.php?id=engwebp",
};
export function available(lang: Language) {
  return bookIds.filter(book => Object.hasOwn(data[lang],book));
}
export type Book = Reading[][];
// A single book is decompressed from the bundle, never from a remote resource.
export async function readBook(lang: Language, book: string): Promise<Book> {
  const catalog: Record<string,string> = data[lang];
  if (!Object.hasOwn(catalog, book)) throw Error("Missing book");
  const input = Uint8Array.from(atob(catalog[book]), c => c.charCodeAt(0));
  const stream = new Blob([input]).stream().pipeThrough(new DecompressionStream("gzip"));
  const chapters: [number,number,string][][] = await new Response(stream).json();
  return chapters.map((ch, i) => ch.map(([verse, end, text]) => ({
    ref: { book, chapter:i+1, verse, ...(end > verse ? {part:"–"+end} : {}) }, text,
  })));
}
export function sourceFor(lang: Language, verses: Reading[]): Source {
  const { editionId, editionVersion } = editions[lang];
  return {id:lang, direction:lang==="he"?"rtl":"ltr", editionId, editionVersion, verses, credit:credits[lang]};
}

export function lookup(reference: string, lang: Language) {
  const match = /^(.+?)\s*(\d{1,3})\s*[:：]\s*(\d{1,3})(?:\s*[-–—至]\s*(?:(\d{1,3})[:：])?(\d{1,3}))?$/.exec(reference.trim());
  if (!match) return null;
  const key = match[1].trim().toLowerCase().replaceAll(" ","");
  const book = available(lang).find(b => [b,books[b].zh,books[b].short,books[b].en].some(s =>
    s.toLowerCase().replaceAll(" ","") === key));
  if (!book) return null;
  return {book, c:+match[2], v:+match[3], toC:+(match[4]||match[2]), toV:+(match[5]||match[3])};
}

export async function parallelSource(base:Source,lang:Language) {
  const first=base.verses[0].ref, last=base.verses.at(-1)!.ref;
  const book=await readBook(lang,first.book);
  const start=first.verse, end=last.part?Number(last.part.slice(1)):last.verse;
  const verses=book.slice(first.chapter-1,last.chapter).flat().filter(({ref})=>
    (ref.chapter>first.chapter||(ref.part?Number(ref.part.slice(1)):ref.verse)>=start) &&
    (ref.chapter<last.chapter||ref.verse<=end));
  if(!verses.length)throw Error("No corresponding verses");
  return sourceFor(lang,verses);
}
