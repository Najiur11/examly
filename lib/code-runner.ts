// Runs a student's JavaScript or Python program in a Web Worker in this browser,
// once per test: the test's input is given on standard input, and what the
// program prints is compared with the expected output.
// Safety: before student code runs, the worker loses network access (fetch,
// XMLHttpRequest, WebSocket, importScripts, nested workers), and a stuck
// program is stopped after a time limit.

export type TestCase = { input: string; output: string };
export type TestResult = { pass: boolean; output: string; error: string | null; expected: string; input: string };

const PYODIDE = "https://cdn.jsdelivr.net/pyodide/v0.26.4/full/";

const WORKER_SOURCE = `
let ready = null;
const lockDown = () => {
  for (const k of ["fetch", "XMLHttpRequest", "WebSocket", "EventSource", "Worker", "SharedWorker", "importScripts", "indexedDB", "caches", "BroadcastChannel", "WebTransport"]) {
    // remove it from the whole prototype chain, then block it on self
    for (let o = self; o; o = Object.getPrototypeOf(o)) { try { delete o[k]; } catch (e) {} }
    try { Object.defineProperty(self, k, { value: undefined, configurable: false, writable: false }); } catch (e) {}
  }
};
async function runJs(code, input) {
  const lines = input.split(/\\r?\\n/);
  let i = 0, out = [];
  const readline = () => (i < lines.length ? lines[i++] : null);
  const consoleShim = { log: (...a) => out.push(a.map(String).join(" ")), error: (...a) => out.push(a.map(String).join(" ")), warn: () => {}, info: (...a) => out.push(a.map(String).join(" ")) };
  try {
    const AsyncFunction = (async () => {}).constructor;
    const fn = new AsyncFunction("readline", "input", "console", "INPUT", '"use strict";\\n' + code);
    await fn(readline, readline, consoleShim, input);
    return { output: out.join("\\n"), error: null };
  } catch (e) {
    return { output: out.join("\\n"), error: String(e && e.message ? e.message : e) };
  }
}
async function runPy(code, input) {
  if (!ready) {
    importScripts("${PYODIDE}pyodide.js");
    ready = loadPyodide({ indexURL: "${PYODIDE}" });
  }
  const py = await ready;
  lockDown();
  const lines = input.split(/\\r?\\n/);
  let i = 0, out = [];
  py.setStdin({ stdin: () => (i < lines.length ? lines[i++] : undefined) });
  py.setStdout({ batched: (s) => out.push(s) });
  py.setStderr({ batched: (s) => out.push(s) });
  try {
    const g = py.globals.get("dict")();
    await py.runPythonAsync(code, { globals: g });
    g.destroy();
    return { output: out.join("\\n"), error: null };
  } catch (e) {
    const msg = String(e && e.message ? e.message : e).trim().split("\\n").slice(-1)[0];
    return { output: out.join("\\n"), error: msg };
  }
}
self.onmessage = async (ev) => {
  const { language, code, input } = ev.data;
  if (language !== "python") lockDown();
  const r = language === "python" ? await runPy(code, input) : await runJs(code, input);
  self.postMessage(r);
};
`;

const norm = (s: string) =>
  s
    .replace(/\r/g, "")
    .split("\n")
    .map((l) => l.replace(/\s+$/, ""))
    .join("\n")
    .trim();

// Runs every test in one worker (Python loads once). The first Python run downloads
// Python into the browser (about 10 MB), so it gets a longer time limit.
export async function runTests(language: string, code: string, tests: TestCase[], perTestMs = 4000): Promise<TestResult[]> {
  const blob = new Blob([WORKER_SOURCE], { type: "text/javascript" });
  const url = URL.createObjectURL(blob);
  const worker = new Worker(url);
  const results: TestResult[] = [];
  try {
    for (const [i, t] of tests.entries()) {
      const limit = language === "python" && i === 0 ? perTestMs + 60_000 : perTestMs;
      const r = await new Promise<{ output: string; error: string | null }>((resolve) => {
        const timer = setTimeout(() => resolve({ output: "", error: "Time limit exceeded (the program took too long)" }), limit);
        worker.onmessage = (ev) => {
          clearTimeout(timer);
          resolve(ev.data);
        };
        worker.onerror = (ev) => {
          clearTimeout(timer);
          resolve({ output: "", error: ev.message || "The program crashed" });
        };
        worker.postMessage({ language, code, input: t.input ?? "" });
      });
      results.push({ pass: !r.error && norm(r.output) === norm(t.output ?? ""), output: r.output, error: r.error, expected: t.output ?? "", input: t.input ?? "" });
      // A stuck program can't be trusted for the next test
      if (r.error?.startsWith("Time limit")) {
        for (const rest of tests.slice(i + 1)) results.push({ pass: false, output: "", error: "Not run (an earlier test timed out)", expected: rest.output, input: rest.input });
        break;
      }
    }
  } finally {
    worker.terminate();
    URL.revokeObjectURL(url);
  }
  return results;
}
