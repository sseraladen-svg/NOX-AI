import assert from "node:assert/strict";
import test from "node:test";
import { mirrorDiff } from "../src/lib/workspace/fsa.ts";

// Minimal stand-in for a browser directory handle.
function dir(entries = {}) {
  return {
    entries,
    async getDirectoryHandle(name, opts) {
      if (!entries[name]) { if (!opts?.create) throw new Error("missing"); entries[name] = dir(); }
      return entries[name];
    },
    async getFileHandle(name) {
      return { createWritable: async () => ({ write: async (c) => { entries[name] = c; }, close: async () => {} }) };
    },
    async removeEntry(name, opts) {
      const entry = entries[name];
      if (entry?.entries && Object.keys(entry.entries).length && !opts?.recursive) throw new Error("not empty");
      delete entries[name];
    },
  };
}

test("renaming a folder keeps files the app never loaded", async () => {
  const root = dir({ src: dir({ "a.js": "A", "photo.png": "binary", deep: dir({ "b.js": "B" }) }) });
  await mirrorDiff(
    root,
    { dirs: ["/src", "/src/deep"], files: { "/src/a.js": "A", "/src/deep/b.js": "B" } },
    { dirs: ["/lib", "/lib/deep"], files: { "/lib/a.js": "A", "/lib/deep/b.js": "B" } },
  );
  assert.deepEqual(Object.keys(root.entries.src.entries), ["photo.png"]);
  assert.equal(root.entries.lib.entries["a.js"], "A");
});
