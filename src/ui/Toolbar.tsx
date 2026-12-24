import { views } from "../preferences/preferences.ts";
import { Columns, Density, FileButtons, Menu, type Controls } from "./AppMenu.tsx";
import { Icon } from "./Icon.tsx";

export function Toolbar(controls: Controls) {
  const { t, prefs, expanded, toggle, change } = controls;
  return <div className="toolbar" role="group" aria-label={t.tools} data-region>
    <button aria-label={t.sidebar} title={t.sidebar + " (Ctrl+B)"} aria-expanded={expanded} onClick={toggle}>
      <Icon name="sidebar" />
    </button>
    <div className="files"><FileButtons controls={controls} /></div>
    <div className="modes" role="group" aria-label={t.analysis}>{views.map(view =>
      <button key={view} aria-label={t[view]} title={t[view]} aria-pressed={prefs.view === view}
        onClick={() => change({ view })}>
        <Icon name={view} /><span>{t[view]}</span>
      </button>)}</div>
    <div className="spacer" />
    <div className="font-size">
      <button aria-label={t.smaller} title={t.smaller + " (Ctrl+−)"} disabled={prefs.font <= 14}
        onClick={() => change({ font: prefs.font - 1 })}><Icon name="minus" /></button>
      <output aria-label={t.font}>{prefs.font} px</output>
      <button aria-label={t.larger} title={t.larger + " (Ctrl++)"} disabled={prefs.font >= 30}
        onClick={() => change({ font: prefs.font + 1 })}><Icon name="plus" /></button>
    </div>
    <Menu label={t.columns} icon="columns"><Columns {...controls} /></Menu>
    <div className="density"><Density {...controls} /></div>
    <Menu label={t.more} icon="more">
      <FileButtons controls={controls} full />
      <label>{t.density}<Density {...controls} /></label>
    </Menu>
  </div>;
}
