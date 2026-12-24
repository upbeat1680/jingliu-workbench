import test from "node:test";
import assert from "node:assert/strict";
import { defaults, validatePreferences, reading } from "../src/preferences/preferences.ts";
import { loadPreferences, persist, key } from "../src/preferences/storage.ts";
import { workshop } from "./fixture.mjs";
import { parseProject, serializeProject } from "../src/core/project.ts";
import { forest } from "../src/core/tree.ts";

test("20-unit fixture round trips with 4 nested levels", () => {
  const project = parseProject(serializeProject(workshop()));
  assert.equal(project.analyses[0].units.length, 20);
  assert.equal(forest(project.analyses[0])[0].depth, 4);
  assert.match(project.sources[1].verses[19].text, /א\u05b8\u0591/);
});

test("versioned storage includes only preference fields", () => {
  const store = new Map();
  const storage = { getItem: k => store.get(k), setItem: (k, v) => store.set(k, v) };
  assert.deepEqual(loadPreferences(storage), defaults);
  const prefs = { ...defaults, ...reading("comfortable"), language: "en", theme: "dark",
    sidebar: false, sidebarWidth: 246, widths: [125, 100, 175], visible: [false, true, false], view: "arc" };
  assert.ok(persist({ ...prefs, path: "private", project: workshop() }, storage));
  assert.deepEqual(loadPreferences(storage), prefs);
  assert.equal(store.size, 1);
  assert.ok(store.has(key));
  assert.equal(defaults.font, 18);
  assert.equal(defaults.sidebarWidth, 200);
});
test("damaged and unavailable preference stores", () => {
  assert.deepEqual(loadPreferences({ getItem: () => "{" }), defaults);
  assert.deepEqual(loadPreferences({ getItem() { throw Error(); } }), defaults);
  assert.equal(persist(defaults, { setItem() { throw Error(); } }), false);
  for (const input of [null, 42, [], {}, { version: 2, language: "en" }]) {
    assert.deepEqual(validatePreferences(input), defaults);
  }
});
for (const [k, v] of Object.entries({
  language: "x", density: "tiny", theme: "day", font: 30.5, spacing: 0, widths: [0, 105, 900],
  visible: [false, false, false], sidebar: "yes", sidebarWidth: 380, view: "unknown",
})) {
  test("recover invalid preference " + k, () => assert.deepEqual(validatePreferences({ ...defaults, [k]: v }), defaults));
}
