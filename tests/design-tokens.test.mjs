import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const css = readdirSync("src/styles").map(file => readFileSync("src/styles/" + file, "utf8")).join("\n");
const tokens = new Map(Array.from(css.matchAll(/--sf-([\w-]+): light-dark\(#(\w{6}), #(\w{6})\)/g), m => [m[1], m.slice(2)]));
function light(hex) {
  return hex.match(/../g).map(s => parseInt(s, 16) / 255)
    .map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
    .reduce((sum, n, i) => sum + n * [.2126, .7152, .0722][i], 0);
}
for (const i of [0, 1]) {
  test(["light", "dark"][i] + " palette contrast", () => {
    function check(fg, bg, target) {
      const a = light(tokens.get(fg)[i]), b = light(tokens.get(bg)[i]);
      assert.ok((Math.max(a,b) + .05) / (Math.min(a,b) + .05) >= target, fg + " on " + bg);
    }
    for (const bg of ["bg", "sidebar", "hover", "selected", "pressed", "surface"]) {
      check("text", bg, 7);
      for (const fg of ["text-secondary", "danger", "accent", "relation-series", "relation-purpose", "relation-concession"]) {
        check(fg, bg, 4.5);
      }
      check("focus", bg, 3);
      check("control-border", bg, 3);
    }
    check("on-accent", "accent", 4.5);
  });
}
test("no network imports or unapproved font resources", () => {
  const assets = css + readFileSync("src/App.css","utf8") + readFileSync("index.html","utf8");
  assert.doesNotMatch(assets, /@font-face|https?:|url\(\s*['"]?\/\//i);
  assert.match(css, /--sf-target-touch: 44px/);
  assert.match(css, /prefers-reduced-motion/);
});
