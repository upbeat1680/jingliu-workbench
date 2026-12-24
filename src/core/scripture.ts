import { check, type Source, type Ref } from "./model.ts";
import type { Language, PhraseProject } from "./phrases.ts";
import { maxText, maxUnits } from "./phrases.ts";
import { serializeDocument } from "./project.ts";

export type Reading = { ref: Ref; text: string };

export function fromVerses(title: string, source: Source, id: string): PhraseProject {
  check(source.verses.length <= maxUnits && source.verses.reduce((n, v) => n + v.text.length, 0) <= maxText, "limit");
  const doc: PhraseProject = {
    schemaVersion: 1, title, id, updatedAt: new Date().toISOString(), sources: [source],
    analyses: [{ id: "phrases", kind: "phrase", baseSourceId: source.id, links: [], alignments: [],
      units: source.verses.map(({text}, i) => ({
        id: "u" + (i + 1),
        spans: [{ sourceId: source.id, verseIndex: i, start: 0, end: text.length }],
      })) }],
  };
  serializeDocument(doc);
  return doc;
}

export function verseNumber(ref: Ref) {
  return String(ref.verse) + (ref.part ?? "");
}

export function citation(first: Ref, last: Ref) {
  const right = last.part?.replace(/^–/, "") ?? last.verse;
  const start = first.chapter + ":" + first.verse;
  if (first.chapter !== last.chapter) return start + "–" + last.chapter + ":" + right;
  return first.verse === right ? start : start + "–" + right;
}

export function editionName(lang: Language) {
  return {zh:"CUV",he:"WLC",el:"SBLGNT",en:"WEB"}[lang];
}
