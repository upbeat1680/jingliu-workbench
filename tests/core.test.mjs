import test from "node:test";
import assert from "node:assert/strict";
import { sample } from "../src/core/samples.ts";
import { forest } from "../src/core/tree.ts";
import { ProjectError } from "../src/core/model.ts";
import { parseProject, serializeProject, maxBytes } from "../src/core/project.ts";
import { diagram } from "../src/layout/diagram.ts";

for (const lang of ["he", "el"]) {
  test(lang + " snapshot, direction and UTF-16 round trip", () => {
    const p = sample(lang);
    assert.equal(p.sources[1].direction, lang === "he" ? "rtl" : "ltr");
    assert.equal(p.sources[1].verses[0].text, lang === "he" ? "אֲנִי הֹלֵךְ בַּדֶּרֶךְ" : "ἀναγινώσκω τὸ βιβλίον");
    assert.deepEqual(parseProject("\ufeff" + serializeProject(p)), p);
    assert.equal(forest(p.analyses[0])[0].depth, 2);
  });
}

test("combining marks, accents and supplementary characters survive unnormalized", () => {
  const p = sample("he");
  const verse = p.sources[1].verses[0];
  verse.text += " א\u05b8\u0591 𝄞";
  const span = p.analyses[0].alignments[0].spans[0];
  span.end = verse.text.length;
  assert.deepEqual(parseProject(serializeProject(p)), p);
  span.end--;
  assert.throws(() => serializeProject(p), ProjectError);
});

test("malformed, oversized UTF-8 and prototype preview rejected", () => {
  for (const text of ["{", "null", "[]", '{"schemaVersion":1,"kind":"scriptureflow-m0-preview"}']) {
    assert.throws(() => parseProject(text), ProjectError);
  }
  const json = serializeProject(sample("el"));
  const boundary = json + " ".repeat(maxBytes - Buffer.byteLength(json));
  assert.ok(parseProject(boundary));
  assert.throws(() => parseProject(boundary + " "), { code: "size" });
  assert.throws(() => parseProject("字".repeat(maxBytes / 2)), { code: "size" });
});

for (const [name, mutate] of Object.entries({
  version: (a, p) => p.schemaVersion++,
  metadata: (a, p) => p.updatedAt = "yesterday",
  direction: (a, p) => p.sources[1].direction = "ltr",
  "duplicate source": (a, p) => p.sources[2].id = "zh",
  "duplicate unit": a => a.units[1].id = a.units[0].id,
  "duplicate node": a => a.nodes[0].id = "n1",
  "invalid offset": a => a.units[1].spans[0].start = 1,
  "duplicate alignment": a => a.alignments[1] = a.alignments[0],
  "missing target": a => a.alignments[0].targetSourceId = "ghost",
  "bad role": a => a.nodes[4].children[0].role = "other",
  "bad relation": a => a.nodes[4].relationId = "foreign",
  "dangling ref": a => a.roots[0] = "ghost",
  cycle: a => a.nodes[4].children[0].nodeId = "root",
  "shared child": a => a.nodes[5].children[0].nodeId = "n1",
  crossing: a => { a.nodes[4].children[1].nodeId = "n2"; a.nodes[5].children[0].nodeId = "n1"; },
  "one child": a => a.nodes[5].children.pop(),
  "orphan group": a => a.roots = ["a", "b"],
  "extra field": (a, p) => p.script = "bad",
})) {
  test("reject " + name, () => {
    const p = sample("he");
    mutate(p.analyses[0], p);
    assert.throws(() => parseProject(JSON.stringify(p)), ProjectError);
    assert.throws(() => serializeProject(p), ProjectError);
  });
}

const boxes = new Map([["u0", { top: 40, bottom: 80 }], ["u1", { top: 80, bottom: 180 }],
  ["u2", { top: 180, bottom: 260 }], ["u3", { top: 260, bottom: 400 }]]);
test("variable row heights and shared bracket / arc anchors", () => {
  const roots = forest(sample("he").analyses[0]);
  const left = diagram(roots, boxes, "bracket", 50);
  const right = diagram(roots, boxes, "arc", 50);
  assert.deepEqual(left.marks.map(m => m.y), [95, 275, 185]);
  assert.deepEqual(right.marks.map(m => m.y), [95, 275, 185]);
  assert.deepEqual(left.marks[0].paths, ["M 125 60 H 75", "M 125 130 H 75", "M 75 60 V 130"]);
  assert.equal(right.marks[2].paths[1], "M 50 275 C 75 275 100 275 100 185");
  const taller = new Map(boxes).set("u3", { top: 260, bottom: 600 });
  assert.equal(diagram(roots, taller, "arc", 50).marks[2].y, 210);
});

test("multiple roots and ternary peer group", () => {
  const a = sample("el").analyses[0];
  a.nodes = a.nodes.slice(0, 5);
  a.nodes[4].children.push({ nodeId: "n2", role: "peer" });
  a.roots = ["a", "n3"];
  const { marks } = diagram(forest(a), boxes, "arc", 50);
  assert.equal(marks.length, 1);
  assert.equal(marks[0].paths.length, 3);
});

test("missing, overlapping or nonfinite geometry", () => {
  const roots = forest(sample("el").analyses[0]);
  const fractional = new Map(boxes).set("u1", { top: 79.99998, bottom: 180.00001 });
  assert.equal(diagram(roots, fractional, "arc", 50).marks.length, 3);
  for (const rows of [new Map(), new Map(boxes).set("u2", { top: 170, bottom: 190 }),
    new Map(boxes).set("u3", { top: 260, bottom: Infinity })]) {
    assert.throws(() => diagram(roots, rows, "arc", 50), { code: "geometry" });
  }
});
