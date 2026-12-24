import { useEffect, useRef, type ReactNode } from "react";
import type { Labels } from "../i18n/messages.ts";
import { defaults, densities, presets, reading, themes, views, type Preferences, type Change } from "../preferences/preferences.ts";
import { Icon } from "./Icon.tsx";

export type FileAction = "open" | "save" | "print";
export type Controls = {
  t: Labels;
  prefs: Preferences;
  change: Change;
  file: (action: FileAction) => void;
  newPassage: () => void;
  busy: boolean;
  original: "he" | "el";
  expanded: boolean;
  toggle: () => void;
};

export function Menu({ label, children, icon }: {
  label: string; children: ReactNode; icon?: "columns" | "more";
}) {
  const root = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) root.current.open = false;
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);
  return <details ref={root} name="menus" className={icon} onBlur={event => {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
  }} onKeyDown={event => {
    const element = event.currentTarget;
    if (event.key === "Escape" && element.open) {
      event.stopPropagation();
      element.open = false;
      element.querySelector("summary")?.focus();
    }
  }}>
    <summary aria-label={label} title={label}>
      {icon && <Icon name={icon} />}
      {icon !== "more" && <><span>{label}</span><Icon name="down" /></>}
    </summary>
    <div className="popover" onClick={event => {
      if ((event.target as Element).closest("button[data-close]") && root.current) {
        root.current.open = false;
        root.current.querySelector("summary")?.focus();
      }
    }}>{children}</div>
  </details>;
}

const shortcuts = { open: "Ctrl+O", save: "Ctrl+Shift+S", print: "Ctrl+P" };
export function FileButtons({ controls, full }: { controls: Controls; full?: boolean }) {
  const { t, file, busy } = controls;
  return <>{(["open", "save", "print"] as const).map(action =>
    <button key={action} disabled={busy} aria-label={t[action]} data-action={action} data-close
      title={t[action] + " (" + shortcuts[action] + ")"} onClick={() => file(action)}>
      <Icon name={action} />{full && <>{t[action]}<kbd>{shortcuts[action]}</kbd></>}
    </button>)}</>;
}

export function Density({ t, prefs, change }: Controls) {
  return <select aria-label={t.density} title={t.density} value={prefs.density}
    onChange={e => {
      const density = densities.find(d => d === e.target.value);
      if (density) change(reading(density));
    }}>
    {densities.map(d => <option key={d} value={d}>{t[d]}</option>)}
  </select>;
}

export function Columns({ t, prefs, change, original }: Controls) {
  const { widths, visible } = prefs;
  return <fieldset>
    <legend>{t.width}</legend>
    {(["zh", original, "en"] as const).map((lang, i) =>
      <div className="column" key={lang}>
        <label><input type="checkbox" checked={visible[i]}
          disabled={visible[i] && visible.filter(Boolean).length === 1}
          onChange={() => {
            const next: Preferences["visible"] = [...visible];
            next[i] = !next[i];
            change({ visible: next });
          }} />{t[lang]}</label>
        <input type="range" min="50" max="200" step="5" value={widths[i]} disabled={!visible[i]}
          aria-label={t[lang] + " " + t.width} onChange={e => {
            const next: Preferences["widths"] = [...widths];
            next[i] = e.target.valueAsNumber;
            change({ widths: next });
          }} />
        <output>{widths[i]}</output>
      </div>)}
  </fieldset>;
}

export function AppMenu(controls: Controls) {
  const { t, prefs, change, expanded, toggle } = controls;
  return <header data-region>
    <strong><Icon name="book" />ScriptureFlow <span>经流</span></strong>
    <Menu label={t.file}><FileButtons controls={controls} full /></Menu>
    <Menu label={t.view}>
      <button onClick={toggle} aria-pressed={expanded}>{t.sidebar}<kbd>Ctrl+B</kbd></button>
      <div className="modes" role="group" aria-label={t.analysis}>
        {views.map(view => <button key={view} aria-pressed={prefs.view === view}
          onClick={() => change({ view })}>{t[view]}</button>)}
      </div>
      <label>{t.density}<Density {...controls} /></label>
      <label>{t.spacing}<input aria-label={t.spacing} type="range" min="1.5" max="2.3"
        step=".05" value={prefs.spacing} onChange={e => change({ spacing: e.target.valueAsNumber })} />
        <output>{prefs.spacing.toFixed(2)}</output></label>
      <Columns {...controls} />
      <button disabled={prefs.font <= 14} onClick={() => change({ font: prefs.font - 1 })}>{t.smaller}<kbd>Ctrl+−</kbd></button>
      <button disabled={prefs.font >= 30} onClick={() => change({ font: prefs.font + 1 })}>{t.larger}<kbd>Ctrl++</kbd></button>
      <button onClick={() => change({ font: presets[prefs.density].font })}>{t.resetFont}<kbd>Ctrl+0</kbd></button>
      <button data-close onClick={() => change({ ...reading(prefs.density), widths: defaults.widths, visible: defaults.visible })}>
        {t.reset}
      </button>
    </Menu>
    <Menu label={t.settings}>
      <label>{t.theme}<select aria-label={t.theme} value={prefs.theme}
        onChange={e => change({ theme: themes.find(theme => theme === e.target.value) })}>
        {themes.map(key => <option key={key} value={key}>{t[key]}</option>)}
      </select></label>
      <label>{t.language}<select aria-label={t.language} value={prefs.language}
        onChange={e => change({ language: e.target.value === "en" ? "en" : "zh" })}>
        <option value="zh">简体中文</option><option value="en">English</option>
      </select></label>
      <button data-close onClick={() => change(defaults)}>{t.resetAll}</button>
    </Menu>
    <div className="spacer" />
    <button className="new-passage" disabled={controls.busy} onClick={controls.newPassage}>{t.newPassage}</button>
  </header>;
}
