import { useRef } from "react";
import { relationName, type Labels } from "../i18n/messages.ts";
import type { Relation } from "../core/model.ts";
import { Icon } from "./Icon.tsx";

export type SourceKey = "hebrew" | "greek" | "local";
type Props = {
  t: Labels;
  width: number;
  resize: (width: number) => void;
  active: SourceKey;
  local?: string;
  select: (key: SourceKey) => void;
  open: () => void;
  busy: boolean;
  relations: (Relation | "unknown")[];
};

export function Sidebar({ t, width, resize, active, local, select, open, busy, relations }: Props) {
  const drag = useRef<number | null>(null);
  const set = (value: number) => resize(Math.max(168, Math.min(300, Math.round(value))));
  function project(key: SourceKey, title: string) {
    return <button aria-current={active === key} title={title} disabled={busy}
      onClick={() => select(key)}><Icon name="document" /><bdi>{title}</bdi></button>;
  }
  return <aside aria-label={t.sidebar} style={{ width }} data-region>
    <nav>
      <h2>{t.projects}</h2>
      <button disabled={busy} onClick={open}><Icon name="open" />{t.open}</button>
      {local && project("local", local)}
      <h2>{t.demos}</h2>
      {project("hebrew", t.hebrew)}
      {project("greek", t.greek)}
      <div className="spacer" />
      {relations.length > 0 && <section>
        <h2>{t.legend}</h2>
        {relations.map(key => <p key={key} className={key}><i />{relationName(t, key)}</p>)}
      </section>}
    </nav>
    <div role="separator" tabIndex={0} aria-orientation="vertical" aria-valuemin={168}
      aria-valuemax={300} aria-valuenow={width} aria-label={t.resize} title={t.resize}
      onPointerDown={e => {
        if (e.button !== 0) return;
        drag.current = e.clientX - width;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e => { if (drag.current !== null) set(e.clientX - drag.current); }}
      onLostPointerCapture={() => { drag.current = null; }}
      onDoubleClick={() => set(200)}
      onKeyDown={e => {
        const values: Record<string, number> = { ArrowLeft: width - 8, ArrowRight: width + 8, Home: 168, End: 300, Enter: 200 };
        if (Object.hasOwn(values, e.key)) {
          e.preventDefault();
          set(values[e.key]);
        }
      }} />
  </aside>;
}
