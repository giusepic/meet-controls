import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { DEFAULT_PORT, PROTOCOL, parseExtensionMessage } from "./protocol.ts";

const here = new URL("./protocol-examples.json", import.meta.url);
const extensionCopy = new URL("../../chrome-extension/protocol-examples.json", import.meta.url);
const examples = JSON.parse(readFileSync(here, "utf8"));

// `extensionToPlugin` is what this plugin receives and parses; `pluginToExtension` is what it sends.

// Two byte-identical copies, never a shared import: ADR 0008.
test("examples file is byte-identical to the extension's copy", (t) => {
  if (!existsSync(extensionCopy)) {
    t.skip("../../chrome-extension/protocol-examples.json is absent (not a full checkout)");
    return;
  }
  assert.ok(readFileSync(here).equals(readFileSync(extensionCopy)), "protocol-examples.json drifted from chrome-extension's copy");
});

test("every valid extension-to-plugin example parses", () => {
  for (const m of examples.valid.extensionToPlugin) {
    assert.notEqual(parseExtensionMessage(JSON.stringify(m)), null, JSON.stringify(m));
  }
});

test("every invalid extension-to-plugin example returns null", () => {
  for (const m of examples.invalid.extensionToPlugin) {
    assert.equal(parseExtensionMessage(JSON.stringify(m)), null, JSON.stringify(m));
  }
  assert.equal(parseExtensionMessage("{not json"), null);
});

test("DEFAULT_PORT and PROTOCOL match the examples", () => {
  assert.equal(examples.defaultPort, DEFAULT_PORT);
  assert.equal(examples.protocol, PROTOCOL);
});
