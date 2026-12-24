import ts from "typescript";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";

// Repository invariants on the TS syntax tree, in addition to tsc's strict checks.
const root = resolve("src");
const errors = [];
for (const file of readdirSync(root, { recursive: true })) {
  if (!/\.tsx?$/.test(file)) continue;
  const path = join(root, file);
  const source = ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest);
  const layer = file.split(sep)[0];
  function visit(node) {
    const fail = message => errors.push(file + ":" + (source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1) + " " + message);
    if (node.kind === ts.SyntaxKind.AnyKeyword) fail("Explicit any");
    if (ts.isIdentifier(node) && ["eval", "fetch", "WebSocket", "XMLHttpRequest"].includes(node.text)) fail("Dynamic code or network");
    if (["core", "layout"].includes(layer)) {
      if (ts.isIdentifier(node) && ["document", "window", "navigator"].includes(node.text)) fail("Browser dependency");
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
        const spec = node.moduleSpecifier?.text;
        if (spec) {
          const target = relative(root, resolve(path, "..", spec)).split(sep)[0];
          if (!spec.startsWith(".") || ![layer, "core"].includes(target)) fail("Layer violation");
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}
if (errors.length) throw new Error(errors.join("\n"));
console.log("TS boundary, offline and explicit-any checks passed");
