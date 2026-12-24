import { useEffect, useMemo, useState } from "react";
import { flushSync } from "react-dom";
import { ProjectError, type Sample } from "./core/model.ts";
import { sample } from "./core/samples.ts";
import { messages, type Labels } from "./i18n/messages.ts";
import { openProject, saveProject } from "./persistence/files.ts";
import { presets } from "./preferences/preferences.ts";
import { usePreferences } from "./preferences/usePreferences.ts";
import { AppMenu, type Controls, type FileAction } from "./ui/AppMenu.tsx";
import { Sidebar, type SourceKey } from "./ui/Sidebar.tsx";
import { Toolbar } from "./ui/Toolbar.tsx";
import { StatusBar } from "./ui/StatusBar.tsx";
import { Stage } from "./ui/Stage.tsx";
import { isPhrase } from "./core/project.ts";
import type { PhraseProject } from "./core/phrases.ts";
import { PhraseWorkbench } from "./ui/PhraseWorkbench.tsx";
import "./App.css";

const demos = { hebrew: sample("he"), greek: sample("el") };
type Status = keyof Labels;

function fileError(error: unknown): Status {
  const code = error instanceof ProjectError ? error.code : error instanceof Error ? error.message : error;
  switch (code) {
    case "segmenter": case "unsupported": case "size": case "path": case "encoding": case "version": return code;
    case "boundary": case "format": case "tree": case "reference": return "invalid";
    default: return "failed";
  }
}

const narrowQuery = "(max-width: 959px)";

export default function App() {
  const { prefs, change, temporary } = usePreferences();
  const { language, theme, density, sidebar, sidebarWidth, widths, visible } = prefs;
  const [phrase, setPhrase] = useState<PhraseProject | null | undefined>(() => document.body.dataset.start === "passage" ? null : undefined);
  const [opened, setOpened] = useState<Sample | null>(null);
  const [active, setActive] = useState<SourceKey>("hebrew");
  const [status, setStatus] = useState<Status>("ready");
  const [printing, setPrinting] = useState(false);
  const [narrow, setNarrow] = useState(() => matchMedia(narrowQuery).matches);
  const [drawer, setDrawer] = useState(false);
  const expanded = narrow ? drawer : sidebar;
  const toggle = () => narrow ? setDrawer(!drawer) : change({ sidebar: !sidebar });
  const t = messages[language];
  const busy = status === "busy";
  const demo = active !== "local";
  const project = demo ? demos[active] : opened!;
  const title = demo ? t[active] : project.title;
  const original = project.sources[1].id === "he" ? "he" : "el";
  const analysis = project.analyses[0];
  const groups = analysis.nodes.filter(n => n.kind === "group");
  const relations = [...new Set(groups.map(n => n.relationId ?? "unknown"))];
  const [w0, w1, w2] = widths;
  const [v0, v1, v2] = visible;
  const columns = useMemo(() => (["zh", original, "en"] as const).map((lang, i) => ({
    lang, width: [w0, w1, w2][i], visible: [v0, v1, v2][i],
  })), [original, w0, w1, w2, v0, v1, v2]);

  useEffect(() => { document.documentElement.lang = language === "zh" ? "zh-Hans" : "en"; }, [language]);
  useEffect(() => {
    const query = matchMedia(narrowQuery);
    const resize = () => { setNarrow(query.matches); setDrawer(false); };
    const before = () => flushSync(() => setPrinting(true));
    const after = () => setPrinting(false);
    query.addEventListener("change", resize);
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      query.removeEventListener("change", resize);
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, []);

  function select(key: SourceKey) {
    setActive(key);
    setStatus("ready");
    if (narrow) {
      setDrawer(false);
      document.querySelector<HTMLElement>(".canvas")?.focus();
    }
  }

  async function file(action: FileAction) {
    if (busy) return;
    if (action === "print") {
      window.print();
      return;
    }
    setStatus("busy");
    try {
      if (action === "open") {
        const loaded = await openProject();
        if (loaded && isPhrase(loaded)) {
          setPhrase(loaded);
        } else if (loaded) {
          setOpened(loaded);
          select("local");
        }
        setStatus(loaded ? "opened" : "cancelled");
      } else {
        setStatus(await saveProject(project));
      }
    } catch (error) {
      setStatus(fileError(error));
    }
  }

  const controls: Controls = { newPassage: () => setPhrase(null), t, prefs, change, original, file, busy, expanded, toggle };
  useShortcuts(controls, drawer, phrase !== undefined);
  if (phrase !== undefined) return <PhraseWorkbench initial={phrase} prefs={prefs} change={change}
    leave={sampleProject => {
      setPhrase(undefined);
      if (sampleProject) { setOpened(sampleProject); select("local"); }
      setStatus(sampleProject ? "opened" : "ready");
    }} />;
  return <div className={printing ? "app printing" : "app"} data-theme={theme}
    data-density={printing ? "standard" : density}>
    <AppMenu {...controls} />
    <Toolbar {...controls} />
    <div className="workspace">
      {expanded && <Sidebar t={t} width={sidebarWidth} resize={width => change({ sidebarWidth: width })}
        active={active} local={opened?.title} select={select} open={() => void file("open")}
        busy={busy} relations={relations} />}
      <main onPointerDown={() => setDrawer(false)} onFocus={() => setDrawer(false)}>
        <article>
          <div className="heading">
            <h1><bdi>{title}</bdi></h1>
            {demo && <span className="badge">{t.demo}</span>}
          </div>
          <div className="canvas" role="region" tabIndex={0} aria-label={t.canvas} data-region>
            <Stage project={project} columns={columns} font={printing ? 17 : prefs.font}
              spacing={printing ? 1.65 : prefs.spacing} density={printing ? "standard" : density}
              printing={printing} view={prefs.view} t={t} />
          </div>
          {demo && <p className="note">{t.note}</p>}
        </article>
      </main>
    </div>
    <StatusBar t={t} status={status} temporary={temporary} units={analysis.units.length} groups={groups.length} />
  </div>;
}

function useShortcuts(controls: Controls, drawer: boolean, editing: boolean) {
  useEffect(() => {
    if (editing) return;
    function key(event: KeyboardEvent) {
      if (event.altKey || event.isComposing || event.defaultPrevented) return;
      if (event.key === "Escape" && drawer) {
        controls.toggle();
        document.querySelector<HTMLButtonElement>(".toolbar button")?.focus();
      }
      if (event.key === "F6") {
        event.preventDefault();
        const regions = Array.from(document.querySelectorAll<HTMLElement>("[data-region]"));
        const index = regions.findIndex(el => el.contains(document.activeElement));
        const start = index < 0 && event.shiftKey ? 0 : index;
        const next = regions[(start + (event.shiftKey ? -1 : 1) + regions.length) % regions.length];
        (next.querySelector<HTMLElement>("summary, button:enabled") ?? next).focus();
      }
      if (!(event.ctrlKey || event.metaKey)) return;
      const { file, toggle, prefs, change } = controls;
      const k = event.key.toLowerCase();
      if (k === "o") void file("open");
      else if (k === "s" && event.shiftKey) void file("save");
      else if (k === "p") void file("print");
      else if (k === "b") toggle();
      else if (k === "0") change({ font: presets[prefs.density].font });
      else if (k === "+" || k === "=") change({ font: Math.min(30, prefs.font + 1) });
      else if (k === "-") change({ font: Math.max(14, prefs.font - 1) });
      else return;
      event.preventDefault();
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [controls, drawer, editing]);
}
