import { check, type Relation } from "../core/model.ts";
import type { Branch } from "../core/tree.ts";

export type RowBox = { top: number; bottom: number };
export type Side = "bracket" | "arc";
export type Mark = {
  id: string;
  relation: Relation | null;
  x: number;
  y: number;
  paths: string[];
};
export const depthOf = (roots: Branch[]) => Math.max(0, ...roots.map(r => r.depth));

export function diagram(roots: Branch[], rows: Map<string, RowBox>, side: Side, lane: number) {
  check(Number.isFinite(lane) && lane > 0, "geometry");
  const width = depthOf(roots) * lane + lane / 2;
  const xAt = (depth: number) => side === "bracket" ? width - depth * lane : depth * lane;
  const marks: Mark[] = [];
  let last = 0;
  function walk(branch: Branch): { x: number; y: number } {
    const x = xAt(branch.depth);
    if ("unitId" in branch) {
      const box = rows.get(branch.unitId);
      // WebView2 rounds adjacent DOMRects independently at fractional display scales.
      check(box && box.top >= 0 && box.top >= last - 0.01 &&
        box.bottom > box.top && Number.isFinite(box.bottom), "geometry");
      last = box.bottom;
      return { x, y: (box.top + box.bottom) / 2 };
    }
    const points = branch.children.map(walk);
    const first = points[0].y;
    const end = points[points.length - 1].y;
    const y = (first + end) / 2;
    const paths = points.map(({ x: cx, y: cy }) => side === "bracket"
      ? `M ${cx} ${cy} H ${x}`
      : `M ${cx} ${cy} C ${(cx + x) / 2} ${cy} ${x} ${cy} ${x} ${y}`);
    if (side === "bracket") paths.push(`M ${x} ${first} V ${end}`);
    marks.push({ id: branch.id, relation: branch.relation, x, y, paths });
    return { x, y };
  }
  roots.forEach(walk);
  return { width, marks };
}
