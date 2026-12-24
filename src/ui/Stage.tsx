import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Sample } from "../core/model.ts";
import { forest, type Branch } from "../core/tree.ts";
import { depthOf, diagram, type RowBox, type Side } from "../layout/diagram.ts";
import { relationName, type Labels } from "../i18n/messages.ts";
import { presets, type Density, type View } from "../preferences/preferences.ts";

function shortLabel(t:Labels,key:import("../core/model.ts").Relation|null) {
  return key==="series"||key==="purpose"||key==="concession"?t[key]:relationName(t,key??"unknown");
}
export type Language = "zh" | "he" | "el" | "en";
export type Column = { lang: Language; width: number; visible: boolean };
type Props = {
  project: Sample;
  columns: Column[];
  font: number;
  density: Density;
  printing: boolean;
  spacing: number;
  view: View;
  t: Labels;
};

function describe(roots: Branch[], project: Sample, t: Labels) {
  const rows = new Map(project.analyses[0].units.map((unit, i) => {
    const ref = project.sources[0].verses[i].ref;
    return [unit.id, String(ref.verse) + (ref.part ?? "")];
  }));
  function branch(node: Branch): string {
    if ("unitId" in node) return rows.get(node.unitId)!;
    return relationName(t, node.relation ?? "unknown") + " (" + node.children.map(branch).join(", ") + ")";
  }
  return roots.map(branch).join(" / ");
}

export function Stage({ project, columns, font, spacing, density, printing, view, t }: Props) {
  const probe = useRef<HTMLDivElement>(null);
  const [lane, setLane] = useState(48);
  const table = useRef<HTMLTableElement>(null);
  const [measurement, setMeasurement] = useState<{ analysis: Sample["analyses"][0]; boxes: Map<string, RowBox> }>();
  const analysis = project.analyses[0];
  const roots = useMemo(() => forest(analysis), [analysis]);
  const visible = columns.filter(c => c.visible);
  const total = visible.reduce((sum, c) => sum + c.width, 0);
  const preset = presets[density];
  const scale = font / preset.font;
  const base = { zh: 150, he: 180, el: 190, en: 170 };
  const minimums = visible.map(c => Math.ceil(base[c.lang] * font / 18));
  const minimum = minimums.reduce((sum, w) => sum + w, 44);
  const labels = [...new Set(analysis.nodes.flatMap(n => n.kind === "group" ? [shortLabel(t,n.relationId)] : []))];
  const depth = depthOf(roots);
  const sideWidth = depth ? lane * (depth + 0.5) : 0;

  useLayoutEffect(() => {
    const grid = table.current!;
    const rows = Array.from(grid.tBodies[0].rows);
    let active = true;
    let frame = 0;
    function measure() {
      if (!active || !grid.offsetHeight) return;
      setLane(Math.max(44, Math.ceil(probe.current!.getBoundingClientRect().width) + 20));
      const origin = grid.getBoundingClientRect().top;
      const next = new Map<string, RowBox>();
      rows.forEach((row, i) => {
        const rect = row.getBoundingClientRect();
        next.set(analysis.units[i].id, { top: rect.top - origin, bottom: rect.bottom - origin });
      });
      setMeasurement(previous => {
        if (previous?.analysis === analysis && analysis.units.every(({ id }) => {
          const old = previous.boxes.get(id);
          const box = next.get(id)!;
          return old?.top === box.top && old.bottom === box.bottom;
        })) return previous;
        return { analysis, boxes: next };
      });
    }
    measure();
    function schedule() {
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; measure(); });
    }
    const observer = new ResizeObserver(schedule);
    [grid, probe.current!, ...rows].forEach(el => observer.observe(el));
    document.fonts.ready.then(measure);
    document.fonts.addEventListener("loadingdone", schedule);
    window.addEventListener("resize", schedule);
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.fonts.removeEventListener("loadingdone", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [analysis, columns, font, spacing, view, t, lane, density, printing]);

  function chart(side: Side) {
    if (!depth || (view !== "both" && side !== view)) return null;
    // Draw parents first so child labels mask the incoming paths.
    const marks = measurement?.analysis === analysis
      ? diagram(roots, measurement.boxes, side, lane).marks.reverse() : [];
    return <div className="chart" aria-hidden="true" style={{ width: sideWidth }}>
      <span>{t[side]}</span>
      <svg aria-hidden="true" data-side={side}>
        {marks.map(({ id, x, y, paths, relation }) => (
          <g key={id} className={relation ?? "unknown"}>
            {paths.map((d, i) => <path key={i} d={d} />)}
            <rect x={x - lane / 2 + 4} y={y - 11} width={lane - 8} height={22} rx={5} />
            <text x={x} y={y} dy=".35em" textAnchor="middle">{shortLabel(t,relation)}</text>
          </g>
        ))}
      </svg>
    </div>;
  }

  function metrics(lang: Language) {
    if (printing) return { fontSize: font * (lang === "he" ? 1.24 : lang === "el" ? 1.08 : 1), lineHeight: spacing };
    const size = lang === "he" || lang === "el" ? preset[lang] * scale : font;
    const offset = { zh: 0, he: 0.15, el: 0.05, en: -0.05 }[lang];
    return { fontSize: size, lineHeight: Number((spacing + offset).toFixed(2)) };
  }

  return <div className="stage">
    <div className="probe" aria-hidden="true" ref={probe}>{labels.map(label => <span key={label}>{label}</span>)}</div>
    {depth > 0 && <div className="sr-only">{t.structure} {describe(roots, project, t)}</div>}
    {chart("bracket")}
    <table ref={table} aria-label={t.analysis} style={{ minWidth: printing ? 0 : minimum }}>
      <colgroup>
        <col style={{ width: 44 }} />
        {visible.map((c, i) => <col key={c.lang} style={{ width: printing
          ? `calc((100% - 44px) * ${c.width / total})`
          : `calc(${minimums[i]}px + (100% - ${minimum}px) * ${c.width / total})` }} />)}
      </colgroup>
      <thead><tr>
        <th>{t.part}</th>
        {visible.map(c => <th key={c.lang}>{t[c.lang]}</th>)}
      </tr></thead>
      <tbody>{analysis.units.map(({ id }, i) => {
        const ref = project.sources[0].verses[i].ref;
        return <tr key={id}>
          <th scope="row" dir="ltr">{ref.verse}{ref.part}</th>
          {visible.map(({ lang }) => {
            const source = project.sources.find(s => s.id === lang)!;
            return <td key={lang} dir={source.direction} lang={lang} style={metrics(lang)}>{source.verses[i].text}</td>;
          })}
        </tr>;
      })}</tbody>
    </table>
    {chart("arc")}
  </div>;
}
