import { check, type LineStyle, type Marks, type Unit } from "./model.ts";

export const maxLabel = 32;
export const maxMemo = 2000;
export type MarkOp =
  | { type: "mark"; field:keyof Marks; text:string }
  | { type: "classify"; ids:string[]; text:string }
  | { type: "line"; target:"parent"|number; style:LineStyle }
  | { type: "caption"; index:number; text:string };

export function setMark(unit:Unit, field:keyof Marks, text:string) {
  check(["category","relation","memo"].includes(field));
  const marks = {...unit.marks};
  if (text) marks[field]=text;
  else delete marks[field];
  const result={...unit,marks};
  if (!Object.keys(marks).length) {
    const {marks: _empty,...plain}=result;
    return plain;
  }
  return result;
}

export function withStyle<T extends {style?:LineStyle}>(edge:T, style:LineStyle) {
  const result={...edge};
  if (Object.keys(style).length) result.style={...style};
  else delete result.style;
  return result;
}

// Preserve all text. Do not silently reconcile divergent interpretations.
export function joinMarks(first:Unit, second:Unit) {
  const marks={...first.marks};
  for (const key of ["relation","category"] as const) {
    const other=second.marks?.[key];
    if (other) {
      check(!marks[key] || marks[key]===other,"conflict");
      marks[key]=other;
    }
  }
  const memo=second.marks?.memo;
  if (memo) {
    marks.memo=marks.memo ? marks.memo+"\n"+memo : memo;
    check(marks.memo.length<=maxMemo,"conflict");
  }
  return Object.keys(marks).length ? {...first,marks} : first;
}
