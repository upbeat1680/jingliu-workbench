import { check, type Anchor, type PhraseAnalysis, type Unit, type WordPin } from "./model.ts";

export function moveDelta(stops: number[], requested: number) {
  check(stops.length && Number.isInteger(requested), "limit");
  return Math.min(32 - Math.max(...stops), Math.max(-Math.min(...stops), requested));
}

// The project has one immutable source. Offsets always address the original
// verse, never a row index, layout coordinate or synthetic joining space.
export function toSource(unit: Unit, pin: Anchor, space: number): WordPin {
  let offset = 0;
  for (const span of unit.spans) {
    const length = span.end - span.start;
    if (pin.start >= offset && pin.end <= offset + length) {
      return { verseIndex: span.verseIndex, start: span.start + pin.start - offset, end: span.start + pin.end - offset };
    }
    offset += length + space;
  }
  check(false, "pin");
}

export function locate(units: Unit[], pin: WordPin, space: number) {
  for (const unit of units) {
    let offset = 0;
    for (const span of unit.spans) {
      if (pin.verseIndex === span.verseIndex && pin.start >= span.start && pin.end <= span.end) {
        return { id: unit.id, start: offset + pin.start - span.start, end: offset + pin.end - span.start };
      }
      offset += span.end - span.start + space;
    }
  }
  check(false, "pin");
}

export function connections(a: PhraseAnalysis) {
  const gap = a.baseSourceId === "zh" ? 0 : 1;
  return (a.references ?? []).map(({from,to}, index) => ({
    index, from: locate(a.units, from, gap), to: locate(a.units, to, gap),
  }));
}
