#!/usr/bin/env node
// Verify runner: runs the layers listed in package.json ("verify" block), in order, and fails
// loudly on a failing, missing, silent (zero tests) or hung layer. Node built-ins only.
// Identical in every repo: change it in all of them in the same piece of work.
//
//   node scripts/verify.mjs <fast|full> [--config <path-to-package.json>]

import { spawn } from "node:child_process";
import { mkdtempSync, openSync, closeSync, readFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const KINDS = ["node-test", "swift-test", "exit-code"];
const DEFAULT_TIMEOUT_SECONDS = 600;
const FAILURE_TAIL_LINES = 40;

const ANSI = /\x1b\[[0-9;]*[A-Za-z]/g;
const stripAnsi = (text) => text.replace(ANSI, "");

/** Sums every `ℹ tests N` / `ℹ pass N` / `ℹ fail N` line (several node --test runs add up). */
export function parseNodeTestSummary(text) {
  const clean = stripAnsi(text);
  const sum = (key) =>
    [...clean.matchAll(new RegExp(`^ℹ ${key} (\\d+)`, "gm"))].reduce((n, m) => n + Number(m[1]), 0);
  const blocks = [...clean.matchAll(/^ℹ tests (\d+)/gm)].length;
  return { tests: sum("tests"), pass: sum("pass"), fail: sum("fail"), skipped: sum("skipped"), blocks };
}

/** The last XCTest "Executed N tests" line, else a swift-testing "Test run with N tests" line. */
export function parseSwiftTestSummary(text) {
  const clean = stripAnsi(text);
  const xc = [...clean.matchAll(/Executed (\d+) tests?, with (\d+) failures?/g)];
  if (xc.length > 0) {
    const last = xc[xc.length - 1];
    return { tests: Number(last[1]), failures: Number(last[2]) };
  }
  const st = [...clean.matchAll(/Test run with (\d+) tests?.*?(passed|failed)/g)];
  if (st.length > 0) {
    const last = st[st.length - 1];
    return { tests: Number(last[1]), failures: last[2] === "passed" ? 0 : 1 };
  }
  return null;
}

// Real npm and shell error lines only. Anchored so a passing test whose *name* mentions a missing
// command (the runner's own tests do) cannot mask a genuine failure.
const MISSING_COMMAND = /^npm (?:error|ERR!) [Mm]issing script:|: command not found$/m;

/** Decides whether a finished layer counts as success, and why not. */
export function judgeLayer(layer, exitCode, output) {
  const fail = (reason) => ({ ok: false, count: null, reason });
  if (exitCode === null) return fail("killed");
  if (exitCode === 127 || (exitCode !== 0 && MISSING_COMMAND.test(output))) {
    return fail("missing command");
  }
  if (exitCode !== 0) return fail(`exit ${exitCode}`);

  if (layer.kind === "exit-code") return { ok: true, count: null, reason: "ok" };

  if (layer.kind === "node-test") {
    const s = parseNodeTestSummary(output);
    if (s.blocks === 0) return fail("no test summary");
    if (s.tests === 0) return fail("zero tests");
    if (s.fail > 0) return fail("failures reported");
    // A skipped test did not run: a guard that trips (a moved file, a missing browser) must not
    // read as a pass. Node counts skipped tests inside `tests N`.
    if (s.skipped > 0) return fail("skipped tests");
    return { ok: true, count: s.tests, reason: "ok" };
  }

  if (layer.kind === "swift-test") {
    const s = parseSwiftTestSummary(output);
    if (s === null) return fail("no test summary");
    if (s.tests === 0) return fail("zero tests");
    if (s.failures > 0) return fail("failures reported");
    return { ok: true, count: s.tests, reason: "ok" };
  }

  return fail("unknown kind");
}

/** Reads the layer list for a mode out of a parsed package.json. `full` = fast + full. */
export function loadLayers(pkg, mode) {
  if (mode !== "fast" && mode !== "full") {
    throw new Error(`unknown mode "${mode}" (expected fast or full)`);
  }
  const block = pkg?.verify;
  if (!block || typeof block !== "object") {
    throw new Error('package.json has no "verify" block');
  }
  const fast = block.fast ?? [];
  const layers = mode === "full" ? [...fast, ...(block.full ?? [])] : [...fast];
  if (layers.length === 0) throw new Error(`the "${mode}" layer list is empty`);

  const seen = new Set();
  for (const layer of layers) {
    if (typeof layer?.name !== "string" || layer.name === "") {
      throw new Error("a layer is missing its name");
    }
    if (typeof layer.run !== "string" || layer.run === "") {
      throw new Error(`layer "${layer.name}" is missing its run command`);
    }
    if (!KINDS.includes(layer.kind)) {
      throw new Error(`layer "${layer.name}" has an unknown kind "${layer.kind}"`);
    }
    if (seen.has(layer.name)) throw new Error(`duplicate layer name "${layer.name}"`);
    seen.add(layer.name);
  }
  return layers;
}

// ---------- CLI ----------

function runLayer(layer, cwd, logPath) {
  return new Promise((resolve) => {
    const fd = openSync(logPath, "w");
    const child = spawn(layer.run, {
      shell: true,
      cwd,
      detached: true,
      stdio: ["ignore", fd, fd],
      env: { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1" },
    });
    let timedOut = false;
    const seconds = layer.timeoutSeconds ?? DEFAULT_TIMEOUT_SECONDS;
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        // already gone
      }
    }, seconds * 1000);
    const done = (exitCode) => {
      clearTimeout(timer);
      closeSync(fd);
      resolve({ exitCode, timedOut });
    };
    child.on("error", () => done(127));
    child.on("close", (code) => done(code));
  });
}

function usage(message) {
  if (message) console.error(message);
  console.error("usage: node scripts/verify.mjs <fast|full> [--config <path>]");
  process.exit(2);
}

async function main(argv) {
  const mode = argv[0];
  if (mode !== "fast" && mode !== "full") usage(`unknown mode "${mode ?? ""}"`);

  let configPath = join(dirname(dirname(fileURLToPath(import.meta.url))), "package.json");
  const i = argv.indexOf("--config");
  if (i !== -1) {
    if (!argv[i + 1]) usage("--config needs a path");
    configPath = argv[i + 1];
  }

  let layers;
  try {
    layers = loadLayers(JSON.parse(readFileSync(configPath, "utf8")), mode);
  } catch (error) {
    console.error(`verify: ${error.message}`);
    process.exit(2);
  }

  const cwd = dirname(realpathSync(configPath));
  const logDir = mkdtempSync(join(tmpdir(), "verify-"));
  const started = Date.now();
  let totalTests = 0;

  for (const [index, layer] of layers.entries()) {
    const logPath = join(logDir, `${String(index + 1).padStart(2, "0")}-${layer.name}.log`);
    const layerStart = Date.now();
    const { exitCode, timedOut } = await runLayer(layer, cwd, logPath);
    const output = readFileSync(logPath, "utf8");
    const verdict = timedOut
      ? { ok: false, count: null, reason: "timeout" }
      : judgeLayer(layer, exitCode, output);
    const secs = ((Date.now() - layerStart) / 1000).toFixed(1);

    if (!verdict.ok) {
      console.log(`✗ ${layer.name}  ${verdict.reason}  ${secs}s`);
      const lines = stripAnsi(output).split("\n");
      console.log(lines.slice(-FAILURE_TAIL_LINES).join("\n"));
      console.log(`log: ${logPath}`);
      process.exit(exitCode ? exitCode : 1);
    }

    totalTests += verdict.count ?? 0;
    const shown = verdict.count === null ? "-" : `${verdict.count} tests`;
    console.log(`✓ ${layer.name}  ${shown}  ${secs}s`);
  }

  const total = ((Date.now() - started) / 1000).toFixed(1);
  console.log(
    `verify ${mode}: ${layers.length} layers, ${totalTests} tests, ${total}s · logs: ${logDir}`,
  );
}

const entry = process.argv[1] ? realpathSync(process.argv[1]) : "";
if (entry === fileURLToPath(import.meta.url)) {
  await main(process.argv.slice(2));
}
