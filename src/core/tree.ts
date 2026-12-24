import { check, type LogicAnalysis, type Relation } from "./model.ts";

export type Branch =
  | { id: string; unitId: string; depth: 0 }
  | { id: string; relation: Relation | null; depth: number; children: Branch[] };

// An ordered traversal checks ownership, coverage and contiguity together.
export function forest({ roots, nodes, units }: LogicAnalysis): Branch[] {
  const index = new Map(nodes.map(node => [node.id, node]));
  const seen = new Set<string>();
  check(index.size === nodes.length && roots.length > 0, "tree");
  check(new Set(units.map(unit => unit.id)).size === units.length, "tree");
  let next = 0;
  function visit(id: string, level: number): Branch {
    const node = index.get(id);
    check(node && !seen.has(id) && level <= 32, "tree");
    seen.add(id);
    if (node.kind === "unit") {
      check(units[next++]?.id === node.unitId, "tree");
      return { id, unitId: node.unitId, depth: 0 };
    }
    check(node.children.length >= 2, "tree");
    const children = node.children.map(child => visit(child.nodeId, level + 1));
    const depth = 1 + Math.max(...children.map(child => child.depth));
    return { id, relation: node.relationId, depth, children };
  }
  const result = roots.map(id => visit(id, 0));
  check(next === units.length && seen.size === nodes.length, "tree");
  return result;
}
