// Windows only. Importing this module starts no process, server or filesystem operation.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync,
  rmdirSync, unlinkSync, writeFileSync,
} from "node:fs";
import { createServer, get } from "node:http";
import { dirname, join, parse, resolve, win32 } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const host = "127.0.0.1";
const edgePaths = ["Program Files (x86)", "Program Files"].map(dir =>
  win32.join("C:\\", dir, "Microsoft", "Edge", "Application", "msedge.exe"));
const powershell = "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe";

export function mode(args) {
  if (!args.length) return "edge";
  assert.ok(args.length === 1 && ["--desktop", "--m0"].includes(args[0]), "Choose only --desktop or --m0");
  return args[0].slice(2);
}

// Each smoke resolves only after confirmed host, job members and helper exit.
export async function sequence(desktop, smoke, complete) {
  const first = await smoke();
  if (desktop) await smoke(first);
  await complete();
}

export function edgePath(value) {
  const match = edgePaths.find(path => path.toLowerCase() === value?.replaceAll("/", "\\").toLowerCase());
  assert.ok(match, "EDGE_PATH must be the installed Edge in Program Files");
  return match;
}

// Check each parent before traversing it. Reject links, junctions and redirected paths.
function inspect(path, directory = true) {
  const stat = lstatSync(path, { bigint: true });
  assert.ok(!stat.isSymbolicLink() && (directory ? stat.isDirectory() : stat.isFile()), "Unexpected path type");
  assert.equal(realpathSync.native(path), path, "Redirected or noncanonical path");
  return stat;
}

function checkedFile(path) {
  const volume = parse(path).root;
  assert.match(volume, /^[A-Za-z]:\\$/);
  let current = volume;
  for (const part of dirname(path).slice(volume.length).split("\\")) {
    current = join(current, part);
    inspect(current);
  }
  inspect(path, false);
  return path;
}

function directory(parent, name, unique = false) {
  const location = join(parent, name);
  assert.equal(dirname(location), parent);
  if (unique || !existsSync(location)) mkdirSync(location);
  inspect(location);
  return location;
}

function identity(path, dir = true) {
  const { dev, ino, birthtimeNs, nlink } = inspect(path, dir);
  assert.ok(ino && (dir || nlink === 1n), "Ambiguous file identity");
  return [dev, ino, birthtimeNs].join("-");
}

export function artifactName(name) {
  assert.match(name, /^(?:(?:desktop|edge|m0)-[a-z-]+\.(?:png|pdf|json)|workshop\.sflow)$/);
  return name;
}

export function verifyOwner(expected, current) {
  expected.ids.forEach((id, i) => assert.equal(current.directory(i), id, "Directory identity changed"));
  assert.equal(current.marker(), expected.marker, "Run marker changed");
  assert.ok(current.token() === expected.token, "Run token changed");
}

export function prepare(kind) {
  assert.equal(process.platform, "win32");
  assert.ok(["m0", "edge", "desktop"].includes(kind));
  assert.ok(!process.env.NODE_USE_ENV_PROXY && !process.execArgv.some(arg => arg.startsWith("--use-env-proxy")),
    "Start with direct loopback networking");
  const base = resolve(root);
  checkedFile(join(base, "tests", "browser.mjs"));
  checkedFile(join(base, "src-tauri", "tauri.conf.json"));
  checkedFile(powershell);
  const exe = checkedFile(kind === "desktop" ? join(base, "src-tauri", "target", "debug", "scriptureflow.exe")
    : edgePath(process.env.EDGE_PATH ?? edgePaths.find(p => existsSync(p))));
  const tests = join(base, "tests");
  const runtime = directory(tests, "runtime.local");
  const results = directory(directory(tests, "results.local"), "m0.1");
  const id = randomUUID();
  const run = directory(runtime, "run-" + id, true);
  const output = directory(results, "run-" + id, true);
  const profile = directory(run, "profile", true);
  const temp = directory(run, "tmp", true);
  const marker = join(run, "owner");
  const token = randomUUID();
  writeFileSync(marker, token, { flag: "wx" });
  const paths = [base, tests, runtime, dirname(results), results, output, run];
  const ids = paths.map(p => identity(p));
  const profileId = identity(profile);
  const tempId = identity(temp);
  const markerId = identity(marker, false);
  const programs = [powershell, exe].map(path => inspect(path, false).ino);
  function checkRun() {
    verifyOwner({ ids, marker: markerId, token }, {
      directory: i => identity(paths[i]),
      marker: () => identity(marker, false),
      token: () => readFileSync(marker, "utf8"),
    });
  }
  function verify() {
    checkRun();
    assert.equal(identity(profile), profileId);
    assert.equal(identity(temp), tempId);
    [powershell, exe].forEach((p, i) => assert.equal(inspect(checkedFile(p), false).ino, programs[i]));
  }
  function write(name, bytes) {
    verify();
    writeFileSync(join(output, artifactName(name)), bytes, { flag: "wx" });
  }
  // Inventory only the two private subtrees, and never follow a link or remove an
  // unexamined entry. A new entry prevents rmdir instead of being swept up.
  function cleanup() {
    verify();
    assert.deepEqual(readdirSync(run).sort(), ["owner", "profile", "tmp"]);
    const plan = [];
    function scan(path, parents = []) {
      const dir = lstatSync(path).isDirectory();
      const stamp = identity(path, dir);
      if (dir) for (const name of readdirSync(path)) {
        const child = join(path, name);
        assert.equal(dirname(child), path);
        scan(child, [...parents, { path, stamp }]);
      }
      plan.push({ path, dir, stamp, parents });
    }
    scan(profile);
    scan(temp);
    verify();
    for (const { path, dir, stamp, parents } of plan) {
      checkRun();
      for (const parent of parents) assert.equal(identity(parent.path), parent.stamp);
      assert.equal(identity(path, dir), stamp);
      if (dir) rmdirSync(path);
      else unlinkSync(path);
    }
    checkRun();
    unlinkSync(marker);
    rmdirSync(run);
  }
  return { base, exe, profile, output, temp, verify, write, cleanup };
}

// serve() and launch() share the project root. Pin the actual server before
// navigation, when the page is still about:blank and cannot supply an origin.
const localServices = new Map();

// Serve only the built entry point and the JS/CSS named in it. No Vite config,
// .env files, arbitrary paths, proxy, downloads or directory serving.
export async function serve(base, baseline) {
  const dist = baseline ? join(base, "M0-checkpoint.local", "dist") : join(base, "dist");
  function asset(path) {
    identity(checkedFile(path), false);
    return readFileSync(path);
  }
  const html = asset(join(dist, "index.html")).toString("utf8");
  const files = new Map([["/", ["text/html; charset=utf-8", html]]]);
  for (const [, name, ext] of html.matchAll(/(?:src|href)="\/assets\/([\w-]+\.(js|css))"/g)) {
    const mime = ext === "js" ? "text/javascript" : "text/css";
    files.set("/assets/" + name, [mime, asset(join(dist, "assets", name))]);
  }
  assert.ok(files.size >= 3, "Missing local build assets");
  const server = createServer((req, res) => {
    const entry = files.get(req.url);
    if (req.method !== "GET" || req.headers.host !== host + ":" + server.address()?.port || !entry) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, {
      "Content-Type": entry[0], "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",
    }).end(entry[1]);
  });
  await new Promise((ok, fail) => {
    server.once("error", fail);
    server.listen(0, host, ok);
  });
  if (localServices.has(base)) {
    server.close();
    throw Error("Ambiguous local service");
  }
  const origin = "http://" + host + ":" + server.address().port;
  const scripts = new Set([...files.keys()].filter(path => path.endsWith(".js")));
  localServices.set(base, { origin, scripts });
  server.once("close", () => localServices.delete(base));
  return {
    origin,
    close: () => { server.close(); server.closeAllConnections(); },
  };
}

export function activePort(text) {
  assert.equal(typeof text, "string");
  const match = /^([1-9]\d{0,4})\r?\n(\/devtools\/browser\/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})(?:\r?\n)?$/i.exec(text);
  assert.ok(match && +match[1] >= 1024 && +match[1] <= 65535, "Invalid DevToolsActivePort");
  return { port: +match[1], path: match[2] };
}

const workerTypes = new Set(["worker", "service_worker", "shared_worker"]);

function allowedWorker(url, desktop, service) {
  const base = desktop ? "http://tauri.localhost" : service?.origin;
  if (safeEvent(url, base, "GET") !== "local" || !url.endsWith(".js")) return false;
  return desktop || (base.startsWith("http://127.0.0.1:") &&
    service.scripts instanceof Set && service.scripts.has(url.slice(base.length)));
}

// Diagnostic labels only; none of these types or schemes is newly authorized.
const diagnosticTypes = new Set(["other", "background_page", "iframe", "browser", "tab", "webview",
  "extension", "worklet", "auction_worklet", "shared_storage_worklet", "portal", "prerender",
  "app", "devtools", "fenced_frame", "service"]);
const diagnosticSchemes = new Set(["http", "https", "about", "edge", "chrome", "chrome-extension",
  "edge-extension", "chrome-untrusted", "edge-untrusted", "devtools", "chrome-devtools",
  "file", "data", "blob", "ws", "wss", "javascript"]);

function unknownTargetLabels(type, raw, desktop, service) {
  const kind = diagnosticTypes.has(type) ? type : typeof type === "string" ? "unrecognized" : "invalid";
  if (typeof raw !== "string" || !raw.trim()) return { kind, scheme: "missing", source: "missing" };
  const match = /^([a-z][a-z0-9+.-]*):/i.exec(raw);
  const value = match?.[1].toLowerCase();
  const scheme = diagnosticSchemes.has(value) ? value : value ? "unrecognized" : "invalid";
  let source = "other";
  if (raw === "about:blank") source = "blank";
  else if (["edge", "chrome", "chrome-untrusted", "edge-untrusted", "devtools", "chrome-devtools", "about"].includes(scheme)) source = "browser-internal";
  else if (["chrome-extension", "edge-extension"].includes(scheme)) source = "extension";
  else if (["blob", "data", "javascript"].includes(scheme)) source = "opaque";
  else if (scheme === "file") source = "file";
  else if (scheme === "http" || scheme === "https") {
    try {
      const parsed = new URL(raw);
      const base = desktop ? "http://tauri.localhost" : service?.origin;
      if (parsed.username || parsed.password) source = "credential-url";
      else if (base && parsed.origin === base) source = "application-origin";
      else if (["127.0.0.1", "localhost", "[::1]"].includes(parsed.hostname)) source = "loopback";
      else source = "non-loopback";
    } catch { source = "invalid"; }
  }
  return { kind, scheme, source };
}

export function pageSocket(targets, desktop, port, origin, { expectedSocket, pending = false, service } = {}) {
  const types = { page: 0, worker: 0, service_worker: 0, shared_worker: 0, unknown: 0 };
  const summary = {
    total: Array.isArray(targets) ? targets.length : null, types, aboutBlank: 0, duplicateId: false,
  };
  // Only fixed labels and counts may reach stderr. Never interpolate a target or its fields.
  function fail(reason) {
    throw Error("CDP target validation: " + JSON.stringify({ reason, ...summary }));
  }
  if (!Array.isArray(targets)) fail("invalid list");
  if (!Number.isInteger(port) || port < 1024 || port > 65535) fail("invalid port");

  const ids = new Set();
  const unknownDetails = new Map();
  const pages = [];
  const prefix = "ws://" + host + ":" + port + "/devtools/page/";
  let malformed = false;
  let badSocket = false;
  let badWorker = false;
  for (const target of targets) {
    const { type, id, url, webSocketDebuggerUrl, title, browserContextId } = target ?? {};
    if (type === "page") {
      types.page++;
      pages.push(target);
      if (url === "about:blank") summary.aboutBlank++;
    } else if (workerTypes.has(type)) types[type]++;
    else {
      types.unknown++;
      const labels = unknownTargetLabels(type, url, desktop, service);
      const key = JSON.stringify(labels);
      const previous = unknownDetails.get(key);
      if (previous) previous.count++;
      else unknownDetails.set(key, { ...labels, count: 1 });
    }

    if (!target || typeof target !== "object" || Array.isArray(target) ||
        typeof type !== "string" || typeof url !== "string" || !url.trim() ||
        (title !== undefined && typeof title !== "string") ||
        (browserContextId !== undefined && typeof browserContextId !== "string") ||
        typeof id !== "string" || !/^[a-z0-9_-]+$/i.test(id)) {
      malformed = true;
      continue;
    }
    const key = id.toLowerCase();
    if (ids.has(key)) summary.duplicateId = true;
    ids.add(key);
    if (workerTypes.has(type) && !allowedWorker(url, desktop, service)) badWorker = true;
    // Workers need no connection. If advertised, their endpoint must also be local.
    if ((type === "page" || Object.hasOwn(target, "webSocketDebuggerUrl")) &&
        webSocketDebuggerUrl !== prefix + id) badSocket = true;
  }
  if (types.unknown) summary.unknownDetails = [...unknownDetails.values()];
  if (malformed) fail("invalid target");
  if (types.unknown) fail("unknown type");
  if (summary.duplicateId) fail("duplicate ID");
  if (badSocket) fail("invalid socket");
  if (badWorker) fail("unexpected worker source");
  // Only initial discovery may wait for a page or for WebView2 to finish loading.
  const canWait = pending && expectedSocket === undefined && origin === undefined;
  if (canWait && !pages.length) return;
  if (pages.length !== 1) fail("expected one page");
  const [page] = pages;
  if (!/^[a-f0-9]{32}$/i.test(page.id)) fail("invalid page ID");
  if (expectedSocket !== undefined && page.webSocketDebuggerUrl !== expectedSocket) fail("page changed");
  if (canWait && desktop && page.url === "about:blank") return;
  if (desktop || origin !== undefined) {
    const base = desktop ? "http://tauri.localhost" : origin;
    if ((!desktop && base === "http://tauri.localhost") || safeEvent(page.url, base, "GET") !== "local" ||
        (page.url !== base + "/" && page.url !== base + "/index.html")) fail("unexpected page URL");
  } else if (page.url !== "about:blank") fail("unexpected start URL");
  return page.webSocketDebuggerUrl;
}

export function safeEvent(raw, origin, method) {
  const local = /^http:\/\/127\.0\.0\.1:([1-9]\d{3,4})$/.exec(origin);
  const desktop = origin === "http://tauri.localhost";
  if (typeof origin !== "string" || typeof raw !== "string" || method !== "GET" ||
      !(desktop || (local && +local[1] >= 1024 && +local[1] <= 65535)) ||
      !raw.startsWith(origin + "/")) return "blocked";
  return /^\/(?:index\.html|favicon\.ico|assets\/[\w-]+\.(?:js|css))?$/.test(raw.slice(origin.length))
    ? "local" : "blocked";
}

export function browserSocket(record, url) {
  const { port, path } = activePort(record);
  assert.ok(url === "ws://" + host + ":" + port + path, "Browser nonce mismatch");
}

// Direct loopback connection without proxy, redirect handling or cookie storage.
function getJson(port, path) {
  return new Promise((resolve, reject) => {
    const req = get({ hostname: host, port, path: "/json/" + path, agent: false,
      signal: AbortSignal.timeout(3000) }, res => {
      res.on("error", reject);
      if (res.statusCode !== 200) {
        res.destroy();
        reject(Error("CDP discovery failed"));
        return;
      }
      let data = "";
      res.setEncoding("utf8");
      res.on("data", chunk => {
        data += chunk;
        if (data.length > 65536) res.destroy(Error("Oversized CDP response"));
      });
      res.on("end", () => {
        try { resolve(JSON.parse(data)); } catch { reject(Error("Invalid CDP JSON")); }
      });
    });
    req.on("error", reject);
  });
}

// A dedicated PowerShell helper joins a fresh unnamed Windows job BEFORE it
// starts the app. Children inherit membership. No kill-on-close, breakaway,
// elevation, profile scripts, process-name killing or machine-wide changes.
// The job count must return to one (this helper) before reuse or deletion.
const supervisor = String.raw`
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class TestJob {
  [DllImport("kernel32.dll")] static extern IntPtr CreateJobObjectW(IntPtr attrs, IntPtr name);
  [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
  [DllImport("kernel32.dll")] static extern bool IsProcessInJob(IntPtr process, IntPtr job, out bool member);
  [DllImport("kernel32.dll")] static extern bool QueryInformationJobObject(IntPtr job, int kind,
      [Out] byte[] data, uint length, IntPtr returned);
  static readonly IntPtr job = CreateJobObjectW(IntPtr.Zero, IntPtr.Zero);
  public static bool Join(IntPtr process) {
    return job != IntPtr.Zero && AssignProcessToJobObject(job, process);
  }
  public static bool Owns(IntPtr process) {
    bool member;
    return IsProcessInJob(process, job, out member) && member;
  }
  public static long[] Members() {
    // JOBOBJECT_BASIC_PROCESS_ID_LIST, Windows x64. Fail closed on overflow.
    byte[] data = new byte[8 + 256 * 8];
    if (IntPtr.Size != 8 || !QueryInformationJobObject(job, 3, data, (uint)data.Length, IntPtr.Zero))
      throw new InvalidOperationException();
    long[] ids = new long[BitConverter.ToUInt32(data, 4)];
    for (int i = 0; i < ids.Length; ++i) ids[i] = BitConverter.ToInt64(data, 8 + i * 8);
    return ids;
  }
  public static uint Active() {
    // JOBOBJECT_BASIC_ACCOUNTING_INFORMATION.ActiveProcesses
    byte[] data = new byte[48];
    if (!QueryInformationJobObject(job, 1, data, 48, IntPtr.Zero)) throw new InvalidOperationException();
    return BitConverter.ToUInt32(data, 40);
  }
}
'@
if (![TestJob]::Join([Diagnostics.Process]::GetCurrentProcess().Handle)) { throw 'job' }
$desktop = $env:SF_MODE -eq 'desktop'
$flags = '--remote-debugging-address=127.0.0.1 --remote-debugging-port=0 --disable-background-networking --disable-sync --no-first-run --disable-component-update'
$start = [Diagnostics.ProcessStartInfo]::new()
$start.FileName = $env:SF_EXE
$start.WorkingDirectory = $env:SF_ROOT
$start.UseShellExecute = $false
$start.CreateNoWindow = $true
$start.RedirectStandardOutput = $true
$start.RedirectStandardError = $true
$start.RedirectStandardInput = $true
if ($desktop) {
  $start.EnvironmentVariables['WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS'] = $flags
  $start.EnvironmentVariables['WEBVIEW2_USER_DATA_FOLDER'] = $env:SF_PROFILE
} else {
  $start.Arguments = $flags + ' --headless=new --disable-extensions --disable-component-extensions-with-background-pages --user-data-dir="' + $env:SF_PROFILE + '" about:blank'
}
$app = [Diagnostics.Process]::Start($start)
$app.StandardInput.Close()
$app.BeginOutputReadLine()
$app.BeginErrorReadLine()
if (![TestJob]::Owns($app.Handle)) { throw 'host' }
[Console]::WriteLine($app.Id)
$ownerId = 0
$bound = $null
while ($null -ne ($request = [Console]::ReadLine())) {
  if ($request -eq 'wait') {
    if (!$app.WaitForExit(15000)) { throw 'host still running' }
    for ($i = 0; $i -lt 150 -and [TestJob]::Active() -ne 1; $i++) { Start-Sleep -Milliseconds 100 }
    if ([TestJob]::Active() -ne 1) { throw 'children still running' }
    [Console]::WriteLine('true')
    exit 0
  }
  if ($request -notmatch '^(inspect|close):([0-9]+):(root|webview)$' -or $app.HasExited) { throw 'request' }
  $action = $Matches[1]
  $port = [int]$Matches[2]
  $expected = $env:SF_PROFILE
  if ($Matches[3] -eq 'webview') { $expected = Join-Path $expected 'EBWebView' }
  $listeners = @(Get-NetTCPConnection -State Listen -LocalPort $port)
  if ($listeners.LocalAddress -notcontains '127.0.0.1') { throw 'no IPv4 listener' }
  foreach ($listener in $listeners) {
    if ($listener.LocalAddress -notin @('127.0.0.1','::1')) { throw 'public listener' }
    if (!$ownerId) { $ownerId = $listener.OwningProcess }
    if ($ownerId -ne $listener.OwningProcess) { throw 'listener changed' }
  }
  $browser = Get-Process -Id $ownerId
  if ($null -eq $bound) { $bound = $browser }
  if ($bound.HasExited -or ![TestJob]::Owns($browser.Handle)) { throw 'foreign listener' }
  if ($desktop) {
    if ($browser.ProcessName -ne 'msedgewebview2') { throw 'not WebView2' }
  } elseif ($ownerId -ne $app.Id) { throw 'not Edge host' }
  $line = (Get-CimInstance Win32_Process -Filter "ProcessId=$ownerId" -Property CommandLine).CommandLine
  $dirs = [regex]::Matches($line, '(?i)(?:^|\s)(?:"--user-data-dir=([^"]+)"|--user-data-dir="([^"]+)"|--user-data-dir=([^\s"]+))(?=\s|$)')
  if ($dirs.Count -ne 1) { throw 'missing or duplicate user data directory' }
  $actual = ($dirs[0].Groups[1].Value + $dirs[0].Groups[2].Value + $dirs[0].Groups[3].Value).TrimEnd('\')
  if ($actual -ne $expected -or $browser.HasExited -or $app.HasExited) { throw 'profile mismatch' }
  if ($action -eq 'close') {
    if (!$desktop -or ![TestJob]::Owns($app.Handle) -or !$app.CloseMainWindow()) { throw 'close refused' }
    [Console]::WriteLine('true')
    continue
  }
  $memory = @()
  try {
    $members = @($app)
    if ($desktop) {
      foreach ($member in [TestJob]::Members()) {
        try {
          $process = Get-Process -Id $member
          if ([TestJob]::Owns($process.Handle) -and $process.ProcessName -eq 'msedgewebview2') { $members += $process }
        } catch { continue }
      }
    }
    $memory = @($members | Select-Object Id,ProcessName,WorkingSet64,PrivateMemorySize64)
  } catch { $memory = @() }
  [Console]::WriteLine((ConvertTo-Json -Compress -InputObject @{owner=$ownerId;memory=$memory}))
}
`;

function helper(run, desktop) {
  run.verify();
  const system = "C:\\Windows\\System32";
  const child = spawn(powershell, ["-NoProfile", "-NonInteractive", "-Command", supervisor], {
    windowsHide: true, cwd: run.base, stdio: ["pipe", "pipe", "ignore"],
    env: {
      SystemRoot: "C:\\Windows", WINDIR: "C:\\Windows", PATH: system,
      PSModulePath: join(system, "WindowsPowerShell", "v1.0", "Modules"),
      TEMP: run.temp, TMP: run.temp,
      SF_ROOT: run.base, SF_EXE: run.exe, SF_PROFILE: run.profile, SF_MODE: desktop ? "desktop" : "edge",
    },
  });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const exit = new Promise(resolve => {
    child.once("error", () => resolve(-1));
    child.once("exit", resolve);
  });
  child.stdin.on("error", () => child.stdin.destroy());
  async function read(command, timeout = 15000) {
    if (command) {
      assert.ok(child.stdin.writable, "Supervisor is unavailable");
      child.stdin.write(command + "\n");
    }
    let timer;
    try {
      const line = await Promise.race([
        lines.next(),
        new Promise((_, reject) => { timer = setTimeout(() => reject(Error("Ownership check timed out")), timeout); }),
      ]);
      assert.ok(!line.done, "Test supervisor refused operation or exited");
      return JSON.parse(line.value);
    } finally {
      clearTimeout(timer);
    }
  }
  return { read, exit, disconnect: () => child.stdin.end() };
}

// Inject I/O so the tests exercise both identity checks and the real exit ordering.
function isApplicationPage(url, desktop, service) {
  const origin = desktop ? "http://tauri.localhost" : service?.origin;
  return typeof url === "string" && typeof origin === "string" &&
    (desktop || origin !== "http://tauri.localhost") &&
    safeEvent(url, origin, "GET") === "local" &&
    (url === origin + "/" || url === origin + "/index.html");
}

export function pageSession({ desktop, port, socket, service, verifyBrowser, listTargets, control, suffix }) {
  assert.ok(typeof socket === "string" && socket.length > 0, "Missing pinned page");
  async function confirmPage(origin) {
    pageSocket(await listTargets(), desktop, port, origin, { expectedSocket: socket, service });
  }
  function verifyAttached(targetInfo, phase) {
    if (phase !== "initial" && phase !== "application") {
      throw Error("Invalid target verification phase");
    }
    if (!targetInfo || typeof targetInfo !== "object" || Array.isArray(targetInfo) ||
        targetInfo.type !== "page" || typeof targetInfo.targetId !== "string" ||
        !/^[a-f0-9]{32}$/i.test(targetInfo.targetId) || typeof targetInfo.url !== "string") {
      throw Error("Invalid attached target");
    }
    const expectedSocket = "ws://" + host + ":" + port + "/devtools/page/" + targetInfo.targetId;
    if (socket !== expectedSocket) throw Error("Attached target identity mismatch");
    const allowed = phase === "initial" && !desktop
      ? targetInfo.url === "about:blank"
      : isApplicationPage(targetInfo.url, desktop, service);
    if (!allowed) {
      throw Error(phase === "initial" && !desktop
        ? "Unexpected initial attached target URL"
        : "Unexpected attached target URL");
    }
  }
  return {
    verifyAttached,
    async verify() {
      const info = await verifyBrowser();
      await confirmPage();
      return info;
    },
    async runPage({ navigate, waitReady, checkPage, checkTarget, runUI }) {
      if (!desktop) await navigate();
      await waitReady();
      await checkPage();
      if (!desktop) {
        // The initial verify() expects about:blank. Keep the same socket after navigation.
        await verifyBrowser();
        assert.ok(service?.origin, "Missing local service origin");
        await confirmPage(service.origin);
      }
      await checkTarget("application");
      await runUI();
    },
    async finish(origin, check, closeEdge) {
      await verifyBrowser();
      assert.ok(origin === (desktop ? "http://tauri.localhost" : service.origin), "Wrong service origin");
      await confirmPage(origin);
      await check();
      await confirmPage(origin);
      if (desktop) assert.equal(await control.read("close" + suffix), true);
      else await closeEdge();
      assert.equal(await control.read("wait", 35000), true);
      assert.equal(await control.exit, 0);
    },
  };
}

// Chromium publishes a browser-specific nonce only after binding its own port.
// A reused profile may briefly contain the previous launch's stale record.
export async function launch(run, desktop, previous) {
  run.verify();
  const service = desktop ? undefined : localServices.get(run.base);
  assert.ok(desktop || service, "Missing local service");
  if (previous) {
    assert.ok(desktop && identity(previous.directory) === previous.profileId, "Profile changed before restart");
  }
  const control = helper(run, desktop);
  try {
    const pid = await control.read();
    assert.ok(Number.isSafeInteger(pid) && pid > 0);
    for (let attempt = 0; attempt < 120; attempt++) {
      await delay(150);
      run.verify();
      const candidates = [run.profile];
      const subdir = join(run.profile, "EBWebView");
      if (desktop && existsSync(subdir)) {
        inspect(subdir);
        candidates.push(subdir);
      }
      const records = candidates.map(dir => join(dir, "DevToolsActivePort")).filter(p => existsSync(p));
      if (!records.length) continue;
      assert.equal(records.length, 1, "Ambiguous debugging profile");
      const record = records[0];
      const profileId = identity(dirname(record));
      const { size } = inspect(record, false);
      if (!size) continue;
      assert.ok(size <= 128n, "Oversized debug record");
      const stamp = identity(record, false);
      const value = readFileSync(record, "utf8");
      const { port, path } = activePort(value);
      if (previous) {
        assert.ok(previous.directory === dirname(record) && previous.profileId === profileId, "WebView profile changed on restart");
        if (path === previous.nonce) continue;
      }
      const suffix = ":" + port + ":" + (dirname(record) === subdir ? "webview" : "root");
      async function verifyBrowser() {
        run.verify();
        if (!desktop) assert.ok(localServices.get(run.base) === service, "Local service changed");
        assert.equal(identity(dirname(record)), profileId);
        assert.equal(identity(record, false), stamp);
        assert.ok(readFileSync(record, "utf8") === value, "Debug record changed");
        const info = await control.read("inspect" + suffix);
        assert.ok(Number.isSafeInteger(info.owner) && info.owner > 0);
        const version = await getJson(port, "version");
        browserSocket(value, version.webSocketDebuggerUrl);
        return info;
      }
      await verifyBrowser();
      let socket;
      for (let i = 0; i < 60; i++) {
        const targets = await getJson(port, "list");
        socket = pageSocket(targets, desktop, port, undefined, { pending: i < 59, service });
        if (socket) break;
        await delay(150);
      }
      assert.ok(socket, "Missing test page");
      await verifyBrowser();
      return {
        socket, proof: { nonce: path, profileId, directory: dirname(record) }, disconnect: control.disconnect,
        ...pageSession({
          desktop, port, socket, service, verifyBrowser, control, suffix,
          listTargets: () => getJson(port, "list"),
        }),
      };
    }
    throw Error("No verified DevToolsActivePort in isolated profile");
  } catch (error) {
    control.disconnect();
    throw error;
  }
}
