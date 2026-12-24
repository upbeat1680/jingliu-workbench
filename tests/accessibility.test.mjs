import test from "node:test";
import assert from "node:assert/strict";
import { messages, relationName } from "../src/i18n/messages.ts";

test("all actions have Chinese and English names", () => {
  assert.deepEqual(Object.keys(messages.zh).sort(), Object.keys(messages.en).sort());
  for (const labels of Object.values(messages)) {
    for (const name of Object.values(labels)) assert.ok(name.trim().length);
    const names = ["series", "concession", "purpose", "unknown"].map(key => relationName(labels, key));
    assert.equal(new Set(names).size, 4);
    assert.ok(names.every(name => !name.endsWith(".")));
  }
});
