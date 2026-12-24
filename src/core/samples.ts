import type { LogicNode, Sample, Source, Span } from "./model.ts";

// Original demonstration sentences from docs/prototype/ScriptureFlow-M0.html.
const sentences = {
  he: [
    ["我走在路上，", "אֲנִי הֹלֵךְ בַּדֶּרֶךְ", "I walk along the road,"],
    ["我看见一棵树。", "וַאֲנִי רֹאֶה עֵץ", "and I see a tree."],
    ["虽然路很长，", "אַף כִּי הַדֶּרֶךְ אֲרֻכָּה", "Although the road is long,"],
    ["我仍然满怀喜乐地行走。", "אֲנִי הֹלֵךְ בְּשִׂמְחָה", "I walk with joy."],
  ],
  el: [
    ["我读书，", "ἀναγινώσκω τὸ βιβλίον", "I read the book,"],
    ["我写下文字。", "καὶ γράφω λόγους", "and I write words."],
    ["我认真学习，", "μανθάνω μετὰ σπουδῆς", "I study diligently,"],
    ["为了明白真理。", "ἵνα γνῶ τὴν ἀλήθειαν", "so that I may know the truth."],
  ],
};

export function sample(lang: "he" | "el"): Sample {
  const rows = sentences[lang];
  const sources: Source[] = ["zh", lang, "en"].map((id, column) => ({
    id, editionId: "demo-" + id, editionVersion: "1",
    direction: id === "he" ? "rtl" : "ltr",
    verses: rows.map((row, i) => ({
      ref: { book: "Demo", chapter: 1, verse: 1 + Math.floor(i / 2), part: i % 2 ? "b" : "a" },
      text: row[column],
    })),
  }));
  function whole(source: Source, i: number): Span {
    return { sourceId: source.id, verseIndex: i, start: 0, end: source.verses[i].text.length };
  }
  const units = rows.map((_, i) => ({ id: "u" + i, spans: [whole(sources[0], i)] }));
  const nodes: LogicNode[] = units.map(({ id }, i) => ({ id: "n" + i, kind: "unit", unitId: id }));
  nodes.push(
    { id: "a", kind: "group", relationId: "series", children: [
      { nodeId: "n0", role: "peer" }, { nodeId: "n1", role: "peer" },
    ] },
    { id: "b", kind: "group", relationId: lang === "he" ? "concession" : "purpose", children: [
      { nodeId: "n2", role: lang === "he" ? "dependent" : "nucleus" },
      { nodeId: "n3", role: lang === "he" ? "nucleus" : "dependent" },
    ] },
    { id: "root", kind: "group", relationId: "series", children: [
      { nodeId: "a", role: "peer" }, { nodeId: "b", role: "peer" },
    ] },
  );
  return {
    schemaVersion: 1, id: "demo-" + lang, updatedAt: "2026-12-11T00:00:00.000Z",
    title: lang === "he" ? "希伯来语排版样例" : "希腊语排版样例", sources,
    analyses: [{
      id: "logic", kind: "logic", baseSourceId: "zh", units, nodes, roots: ["root"],
      alignments: sources.slice(1).flatMap(source => units.map(({ id }, i) => ({
        unitIds: [id], targetSourceId: source.id, spans: [whole(source, i)], confirmed: true,
      }))),
    }],
  };
}
