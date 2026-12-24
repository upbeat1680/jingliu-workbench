import { check, type LogicAnalysis, type PhraseAnalysis, type Project, type Unit } from "./model.ts";

export const languages = ["zh", "he", "el", "en"] as const;
export type Language = typeof languages[number];
export type PhraseProject = Omit<Project,"analyses"> & { analyses: [PhraseAnalysis] | [PhraseAnalysis,LogicAnalysis] };
export const maxText = 65_536;
export const maxUnits = 256;

export function boundaries(text: string) {
  check(typeof Intl !== "undefined" && typeof Intl.Segmenter === "function", "segmenter");
  const segments = new Intl.Segmenter("und", { granularity: "grapheme" }).segment(text);
  const offsets = new Set<number>();
  for(const segment of segments)offsets.add(segment.index);
  offsets.add(text.length);
  return offsets;
}

// Parent direction is independent of reading order. No inferred syntactic links.
export function ancestry(a: PhraseAnalysis) {
  const ids = new Set(a.units.map(u => u.id));
  const parents = new Map<string, string>();
  for (const { childId, parentId } of a.links) {
    check(ids.has(childId) && ids.has(parentId) && !parents.has(childId), "reference");
    parents.set(childId, parentId);
  }
  const depths = new Map<string, number>();
  for (const id of ids) {
    const seen = new Set<string>();
    let next = parents.get(id);
    while (next !== undefined) {
      check(!seen.has(next) && seen.size < 32, "tree");
      seen.add(next);
      next = parents.get(next);
    }
    depths.set(id, seen.size);
  }
  return { parents, depths };
}

export function separator(p: PhraseProject) {
  return p.sources[0].id === "zh" ? "" : " ";
}
export function sliceUnit(project: PhraseProject, unit: Unit) {
  return unit.spans.map(s => project.sources[0].verses[s.verseIndex].text.slice(s.start,s.end)).join(separator(project));
}
