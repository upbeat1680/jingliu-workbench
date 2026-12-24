import type {Unit} from "./model.ts";
export function partition(spans:Unit["spans"],offset:number,space:number) {
    let remaining = offset;
    const left: Unit["spans"] = [], right: Unit["spans"] = [];
    for (const span of spans) {
      const size = span.end - span.start;
      if (remaining >= size) left.push(span);
      else if (remaining <= 0) right.push(span);
      else {
        left.push({ ...span, end: span.start + remaining });
        right.push({ ...span, start: span.start + remaining });
      }
      remaining -= size + space;
    }
    return {left,right};
}

export function combine(spans:Unit["spans"],next:Unit) {
    const joined = spans.slice();
    for (const span of next.spans) {
      const last = joined[joined.length - 1];
      if (last?.verseIndex === span.verseIndex) joined[joined.length - 1] = { ...last, end:span.end };
      else joined.push(span);
    }
    return joined;
}
