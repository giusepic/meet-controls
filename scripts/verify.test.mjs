import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync, copyFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  parseNodeTestSummary,
  parseSwiftTestSummary,
  judgeLayer,
  loadLayers,
} from "./verify.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const script = join(here, "verify.mjs");

const nodeSummary = (tests, pass, fail, skipped = 0) =>
  `ℹ tests ${tests}\nℹ suites 0\nℹ pass ${pass}\nℹ fail ${fail}\nℹ cancelled 0\nℹ skipped ${skipped}\n`;

// ---------- parseNodeTestSummary ----------

test("parseNodeTestSummary sums two concatenated summaries", () => {
  const text = nodeSummary(3, 3, 0) + "some output\n" + nodeSummary(4, 3, 1);
  assert.deepEqual(parseNodeTestSummary(text), { tests: 7, pass: 6, fail: 1, skipped: 0, blocks: 2 });
});

test("parseNodeTestSummary sums skipped tests across summaries", () => {
  const text = nodeSummary(3, 2, 0, 1) + nodeSummary(4, 2, 0, 2);
  assert.equal(parseNodeTestSummary(text).skipped, 3);
});

test("parseNodeTestSummary reads ANSI-coloured output", () => {
  const text =
    "\x1b[34mℹ tests 5\x1b[39m\n\x1b[34mℹ pass 5\x1b[39m\n\x1b[34mℹ fail 0\x1b[39m\n";
  assert.deepEqual(parseNodeTestSummary(text), { tests: 5, pass: 5, fail: 0, skipped: 0, blocks: 1 });
});

test("parseNodeTestSummary returns zeros when there is no summary", () => {
  assert.deepEqual(parseNodeTestSummary("hello\nworld\n"), {
    tests: 0,
    pass: 0,
    fail: 0,
    skipped: 0,
    blocks: 0,
  });
});

// ---------- parseSwiftTestSummary ----------

test("parseSwiftTestSummary takes the last XCTest Executed line", () => {
  const text =
    "Test Suite 'A' passed.\n\t Executed 4 tests, with 0 failures (0 unexpected) in 0.1 seconds\n" +
    "Test Suite 'All tests' failed.\n\t Executed 12 tests, with 1 failure (1 unexpected) in 0.3 seconds\n";
  assert.deepEqual(parseSwiftTestSummary(text), { tests: 12, failures: 1 });
});

test("parseSwiftTestSummary reads a swift-testing passed summary", () => {
  const text = "✔ Test run with 9 tests in 2 suites passed after 0.1 seconds.\n";
  assert.deepEqual(parseSwiftTestSummary(text), { tests: 9, failures: 0 });
});

test("parseSwiftTestSummary reads a swift-testing failed summary", () => {
  const text = "✘ Test run with 9 tests in 2 suites failed after 0.1 seconds with 2 issues.\n";
  const r = parseSwiftTestSummary(text);
  assert.equal(r.tests, 9);
  assert.ok(r.failures >= 1);
});

test("parseSwiftTestSummary returns null for unrelated text", () => {
  assert.equal(parseSwiftTestSummary("nothing to see here\n"), null);
});

// ---------- judgeLayer ----------

const nodeLayer = { name: "x", run: "x", kind: "node-test" };

test("judgeLayer: node-test with tests and no failures is ok", () => {
  const r = judgeLayer(nodeLayer, 0, nodeSummary(3, 3, 0));
  assert.deepEqual(r, { ok: true, count: 3, reason: "ok" });
});

test("judgeLayer: node-test with zero tests is 'zero tests'", () => {
  const r = judgeLayer(nodeLayer, 0, nodeSummary(0, 0, 0));
  assert.equal(r.ok, false);
  assert.equal(r.reason, "zero tests");
});

test("judgeLayer: node-test with no summary is 'no test summary'", () => {
  const r = judgeLayer(nodeLayer, 0, "all good\n");
  assert.equal(r.ok, false);
  assert.equal(r.reason, "no test summary");
});

test("judgeLayer: node-test reporting failures with exit 0 is 'failures reported'", () => {
  const r = judgeLayer(nodeLayer, 0, nodeSummary(3, 2, 1));
  assert.equal(r.ok, false);
  assert.equal(r.reason, "failures reported");
});

test("judgeLayer: node-test with a skipped test is 'skipped tests'", () => {
  const r = judgeLayer(nodeLayer, 0, nodeSummary(3, 2, 0, 1));
  assert.equal(r.ok, false);
  assert.equal(r.reason, "skipped tests");
});

test("judgeLayer: node-test where every test skipped is 'skipped tests'", () => {
  const r = judgeLayer(nodeLayer, 0, nodeSummary(1, 0, 0, 1));
  assert.equal(r.ok, false);
  assert.equal(r.reason, "skipped tests");
});

test("judgeLayer: non-zero exit is 'exit <code>'", () => {
  const r = judgeLayer(nodeLayer, 1, nodeSummary(3, 2, 1));
  assert.equal(r.ok, false);
  assert.equal(r.reason, "exit 1");
});

test("judgeLayer: exit 127 is 'missing command'", () => {
  assert.equal(judgeLayer(nodeLayer, 127, "").reason, "missing command");
});

test("judgeLayer: npm Missing script is 'missing command'", () => {
  const r = judgeLayer(nodeLayer, 1, 'npm error Missing script: "x"\n');
  assert.equal(r.reason, "missing command");
});

test("judgeLayer: command not found is 'missing command'", () => {
  const r = judgeLayer(nodeLayer, 1, "sh: nope: command not found\n");
  assert.equal(r.reason, "missing command");
});

test("judgeLayer: passing test names that mention missing commands do not mask a real failure", () => {
  const output =
    "✔ judgeLayer: npm Missing script is 'missing command' (0.05ms)\n" +
    "✔ judgeLayer: command not found is 'missing command' (0.04ms)\n" +
    "✖ something real (0.10ms)\n" +
    nodeSummary(3, 2, 1);
  assert.equal(judgeLayer(nodeLayer, 1, output).reason, "exit 1");
});

test("judgeLayer: null exit is 'killed'", () => {
  assert.equal(judgeLayer(nodeLayer, null, "").reason, "killed");
});

test("judgeLayer: exit-code layer with exit 0 is ok with null count", () => {
  const r = judgeLayer({ name: "b", run: "b", kind: "exit-code" }, 0, "built\n");
  assert.deepEqual(r, { ok: true, count: null, reason: "ok" });
});

test("judgeLayer: swift-test with zero tests is 'zero tests'", () => {
  const r = judgeLayer(
    { name: "h", run: "h", kind: "swift-test" },
    0,
    "\t Executed 0 tests, with 0 failures (0 unexpected) in 0.0 seconds\n",
  );
  assert.equal(r.reason, "zero tests");
});

test("judgeLayer: swift-test with tests is ok", () => {
  const r = judgeLayer(
    { name: "h", run: "h", kind: "swift-test" },
    0,
    "\t Executed 12 tests, with 0 failures (0 unexpected) in 0.3 seconds\n",
  );
  assert.deepEqual(r, { ok: true, count: 12, reason: "ok" });
});

// ---------- loadLayers ----------

const L = (name) => ({ name, run: `echo ${name}`, kind: "exit-code" });

test("loadLayers: fast returns the fast list", () => {
  const pkg = { verify: { fast: [L("a"), L("b")], full: [L("c")] } };
  assert.deepEqual(loadLayers(pkg, "fast").map((l) => l.name), ["a", "b"]);
});

test("loadLayers: full is fast followed by full, in order", () => {
  const pkg = { verify: { fast: [L("a"), L("b")], full: [L("c")] } };
  assert.deepEqual(loadLayers(pkg, "full").map((l) => l.name), ["a", "b", "c"]);
});

test("loadLayers throws on an unknown mode", () => {
  assert.throws(() => loadLayers({ verify: { fast: [L("a")] } }, "slow"), /mode/i);
});

test("loadLayers throws when the verify block is missing", () => {
  assert.throws(() => loadLayers({}, "fast"), /verify/);
});

test("loadLayers throws on an empty fast list", () => {
  assert.throws(() => loadLayers({ verify: { fast: [] } }, "fast"), /empty|no layers/i);
});

test("loadLayers throws on an unknown kind", () => {
  const pkg = { verify: { fast: [{ name: "a", run: "x", kind: "weird" }] } };
  assert.throws(() => loadLayers(pkg, "fast"), /kind/);
});

test("loadLayers throws on a missing name or run", () => {
  assert.throws(() => loadLayers({ verify: { fast: [{ run: "x", kind: "exit-code" }] } }, "fast"), /name/);
  assert.throws(() => loadLayers({ verify: { fast: [{ name: "a", kind: "exit-code" }] } }, "fast"), /run/);
});

test("loadLayers throws on a duplicate layer name", () => {
  const pkg = { verify: { fast: [L("a"), L("a")] } };
  assert.throws(() => loadLayers(pkg, "fast"), /duplicate/i);
});

// ---------- CLI ----------

function makeConfig(layers, mode = "fast") {
  const dir = mkdtempSync(join(tmpdir(), "verify-test-"));
  const pkg = { name: "t", private: true, verify: { [mode]: layers } };
  if (mode === "full") pkg.verify.fast = pkg.verify.fast ?? [];
  const cfg = join(dir, "package.json");
  writeFileSync(cfg, JSON.stringify(pkg));
  return cfg;
}

const printSummary = (n) =>
  `node -e "console.log('ℹ tests ${n}');console.log('ℹ pass ${n}');console.log('ℹ fail 0')"`;

function runCli(args, opts = {}) {
  return spawnSync(process.execPath, [opts.script ?? script, ...args], {
    encoding: "utf8",
    cwd: opts.cwd,
    timeout: 60000,
  });
}

test("CLI: all layers passing exits 0 and prints the total line", () => {
  const cfg = makeConfig([
    { name: "one", run: printSummary(2), kind: "node-test" },
    { name: "two", run: printSummary(3), kind: "node-test" },
  ]);
  const r = runCli(["fast", "--config", cfg]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /verify fast: 2 layers, 5 tests/);
});

test("CLI: a zero-test layer fails with 'zero tests'", () => {
  const cfg = makeConfig([{ name: "empty", run: printSummary(0), kind: "node-test" }]);
  const r = runCli(["fast", "--config", cfg]);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /zero tests/);
});

test("CLI: a layer whose tests were skipped fails with 'skipped tests'", () => {
  const cfg = makeConfig([
    {
      name: "skippy",
      run: `node -e "console.log('ℹ tests 2');console.log('ℹ pass 1');console.log('ℹ fail 0');console.log('ℹ skipped 1')"`,
      kind: "node-test",
    },
  ]);
  const r = runCli(["fast", "--config", cfg]);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /skipped tests/);
});

test("CLI: a failing layer passes its exit code through", () => {
  const cfg = makeConfig([{ name: "bad", run: `node -e "process.exit(3)"`, kind: "exit-code" }]);
  const r = runCli(["fast", "--config", cfg]);
  assert.equal(r.status, 3);
});

test("CLI: a missing npm script is reported as 'missing command'", () => {
  const cfg = makeConfig([{ name: "nope", run: "npm run nope", kind: "exit-code" }]);
  const r = runCli(["fast", "--config", cfg]);
  assert.notEqual(r.status, 0);
  assert.match(r.stdout, /missing command/);
});

test("CLI: stops at the first failing layer", () => {
  const cfg = makeConfig([
    { name: "first", run: `node -e "process.exit(1)"`, kind: "exit-code" },
    { name: "second", run: `node -e "console.log('MARKER_SECOND_RAN')"`, kind: "exit-code" },
  ]);
  const r = runCli(["fast", "--config", cfg]);
  assert.equal(r.status, 1);
  assert.ok(!r.stdout.includes("MARKER_SECOND_RAN"));
});

test("CLI: a hung layer times out, is killed, and the run ends quickly", () => {
  const cfg = makeConfig([
    {
      name: "hang",
      run: `node -e "setTimeout(()=>{},60000)"`,
      kind: "exit-code",
      timeoutSeconds: 1,
    },
  ]);
  const start = Date.now();
  const r = runCli(["fast", "--config", cfg]);
  assert.ok(Date.now() - start < 10000, "took too long");
  assert.notEqual(r.status, 0);
  assert.match(r.stdout, /timeout/);
});

test("CLI: a bad mode exits 2", () => {
  const cfg = makeConfig([{ name: "a", run: "true", kind: "exit-code" }]);
  assert.equal(runCli(["slow", "--config", cfg]).status, 2);
});

test("CLI: ANSI-coloured child output is still parsed", () => {
  const cfg = makeConfig([
    {
      name: "colour",
      run: `node -e "console.log('\\x1b[34mℹ tests 4\\x1b[39m');console.log('ℹ fail 0')"`,
      kind: "node-test",
    },
  ]);
  const r = runCli(["fast", "--config", cfg]);
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /4 tests/);
});

test("CLI: run from a subdirectory resolves the repo root config and cwd", () => {
  const root = mkdtempSync(join(tmpdir(), "verify-root-"));
  mkdirSync(join(root, "scripts"));
  mkdirSync(join(root, "sub"));
  copyFileSync(script, join(root, "scripts", "verify.mjs"));
  writeFileSync(
    join(root, "package.json"),
    JSON.stringify({
      verify: {
        fast: [
          {
            name: "rootcheck",
            run: `node -e "process.exit(require('fs').existsSync('package.json')?0:1)"`,
            kind: "exit-code",
          },
        ],
      },
    }),
  );
  const r = runCli(["fast"], {
    script: join(realpathSync(root), "scripts", "verify.mjs"),
    cwd: join(root, "sub"),
  });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /verify fast: 1 layers/);
});
