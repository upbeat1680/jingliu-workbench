// Synthetic inputs only. No browser, child process, filesystem fixture or network.
import assert from "node:assert/strict";
import test from "node:test";
import {
  activePort, artifactName, browserSocket, edgePath, mode, pageSession, pageSocket,
  safeEvent, sequence, verifyOwner,
} from "./browser-safety.mjs";

const origin = "http://127.0.0.1:51731";
const desktop = "http://tauri.localhost";
const port = 45321;
const ws = "ws://127.0.0.1:" + port;
const path = "/devtools/browser/00112233-abcd-4123-abcd-0123456789ab";
const record = port + "\r\n" + path;
const id = "ABCDEF0123456789ABCDEF0123456789";
const socket = ws + "/devtools/page/" + id;
const page = { id, url: "about:blank", type: "page", webSocketDebuggerUrl: socket };

test("modes are exclusive and unknown flags cannot be forwarded", () => {
  assert.equal(mode([]), "edge");
  assert.equal(mode(["--desktop"]), "desktop");
  assert.equal(mode(["--m0"]), "m0");
  for (const args of [["--desktop", "--m0"], ["--m0", "--m0"], ["--user-data-dir=X"], ["--edge"]]) {
    assert.throws(() => mode(args));
  }
});

test("EDGE_PATH must be a standard absolute install path", () => {
  const exe = "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe";
  assert.equal(edgePath(exe.toLowerCase()), exe);
  assert.equal(edgePath(exe.replaceAll("\\", "/")), exe);
  for (const value of [undefined, "", "msedge.exe", "\\\\host\\msedge.exe", exe + " --flag",
    exe + ":stream", "C:\\tmp\\msedge.exe", exe.replace("Edge", "Edge\\..\\Edge")]) {
    assert.throws(() => edgePath(value));
  }
});

test("port record requires a valid port and one UUID path", () => {
  assert.deepEqual(activePort(record), { port, path });
  assert.deepEqual(activePort(port + "\n" + path + "\n"), { port, path });
  for (const value of ["0", "80", "65536", "01234", "-1", "1e4", "45321 "]) {
    assert.throws(() => activePort(value + "\n" + path));
  }
  for (const value of [record + "\nextra", record + "?x", record.slice(0, -1), [record]]) {
    assert.throws(() => activePort(value));
  }
});

test("browser socket must echo this launch's nonce and exact endpoint", () => {
  browserSocket(record, ws + path);
  for (const url of [ws + path.replace("abcd", "baad"), socket, ws + path + "#x",
    ws.replace("127.0.0.1", "localhost") + path, ws.replace("45321", "45322") + path]) {
    assert.throws(() => browserSocket(record, url));
  }
});

test("one expected page, no malformed extra targets or lookalike Tauri URLs", () => {
  assert.equal(pageSocket([page], false, port), socket);
  assert.equal(pageSocket([{ ...page, url: desktop + "/" }], true, port), socket);
  assert.equal(pageSocket([{ ...page, url: origin + "/" }], false, port, origin), socket);
  for (const list of [[], [page, page], [page, { type: "worker" }], [{ ...page, type: "iframe" }]]) {
    assert.throws(() => pageSocket(list, false, port));
  }
  for (const url of [desktop + ".invalid/", desktop + "@other/", desktop + "/?x", "about:blank",
    "https://tauri.localhost/", "http://other/tauri.localhost", [desktop + "/"]]) {
    assert.throws(() => pageSocket([{ ...page, url }], true, port));
  }
});

test("page socket rejects protocol, credentials, address, port and target substitutions", () => {
  for (const url of [socket.replace("ws:", "wss:"), socket.replace("//", "//user@"),
    socket.replace("127.0.0.1", "127.0.0.2"), socket.replace("45321", "45322"),
    socket.replace(id, "0".repeat(32)), socket + "?q", socket + "#x", ws + path]) {
    assert.throws(() => pageSocket([{ ...page, webSocketDebuggerUrl: url }], false, port));
  }
  assert.throws(() => pageSocket([{ ...page, id: "../browser" }], false, port));
  assert.throws(() => pageSocket([page], false, "45321"));
});

test("requests allow local read-only documents and assets, never IPC or secrets in logs", () => {
  for (const base of [origin, desktop]) {
    for (const item of ["/", "/index.html", "/assets/index-A_1.js", "/assets/index-A_1.css"]) {
      assert.equal(safeEvent(base + item, base, "GET"), "local");
    }
    for (const raw of [base + "/?token=secret", base + "/../", base + "/assets/%2e%2e/file.js",
      base + "/assets/file.js#x", "http://ipc.localhost/save_project", "ipc://localhost/open_project",
      "file:///test", "ws://127.0.0.1:51731/", "https://example.invalid/", "http://127.0.0.1:51732/"]) {
      assert.equal(safeEvent(raw, base, "GET"), "blocked");
    }
    assert.equal(safeEvent(base + "/", base, "POST"), "blocked");
  }
  assert.equal(safeEvent(desktop + "/", origin, "GET"), "blocked");
  assert.equal(safeEvent(origin + "/", desktop, "GET"), "blocked");
});

test("only test artifact basenames, no traversal or alternate data streams", () => {
  for (const name of ["edge-light.png", "m0-greek.pdf", "desktop-metrics.json", "workshop.sflow"]) {
    assert.equal(artifactName(name), name);
  }
  for (const name of ["../workshop.sflow", "..\\edge-light.png", "C:\\workshop.sflow",
    "workshop.sflow:stream", "project.sflow", "desktop-a.png.exe"]) {
    assert.throws(() => artifactName(name));
  }
});

test("ownership is checked from parent to child before reading a marker", () => {
  const expected = { ids: ["parent", "run"], marker: "file", token: "nonce" };
  const current = { directory: i => expected.ids[i], marker: () => "file", token: () => "nonce" };
  verifyOwner(expected, current);
  const calls = [];
  assert.throws(() => verifyOwner(expected, {
    directory: i => { calls.push(i); return "replacement"; },
    marker: () => calls.push("marker"), token: () => calls.push("token"),
  }));
  assert.deepEqual(calls, [0]);
  assert.throws(() => verifyOwner(expected, { ...current, marker: () => "replacement" }));
  assert.throws(() => verifyOwner(expected, { ...current, token: () => "previous-run" }));
});

test("failed exit confirmation at either launch forbids completion", async () => {
  for (const failAt of [1, 2]) {
    let count = 0;
    let completed = false;
    await assert.rejects(sequence(true, async () => {
      if (++count === failAt) throw Error("unverified exit");
      return "proof";
    }, () => { completed = true; }), /unverified exit/);
    assert.equal(count, failAt);
    assert.equal(completed, false);
  }
});

test("restart and completion await prior confirmations", async () => {
  for (const isDesktop of [true, false]) {
    const events = [];
    await sequence(isDesktop, async previous => {
      events.push(previous ?? "first");
      await Promise.resolve();
      events.push("exit");
      return "restart";
    }, () => events.push("complete"));
    assert.deepEqual(events, isDesktop ? ["first", "exit", "restart", "exit", "complete"]
      : ["first", "exit", "complete"]);
  }
});

function target(type, digit, url = origin + "/assets/worker.js") {
  const id = digit.repeat(32);
  return { type, id, url, webSocketDebuggerUrl: ws + "/devtools/page/" + id };
}

const worker = target("worker", "1");
const loaded = { ...page, url: origin + "/" };
const service = { origin, scripts: new Set(["/assets/worker.js"]) };
const pinned = { expectedSocket: socket, service };

test("E01 one valid blank page, including after connection", () => {
  assert.equal(pageSocket([page], false, port), socket);
  assert.equal(pageSocket([page], false, port, undefined, pinned), socket);
});

test("E02 one page and an approved worker", () => {
  assert.equal(pageSocket([page, worker], false, port, undefined, { service }), socket);
});

test("E03 the worker can precede the page", () => {
  assert.equal(pageSocket([worker, page], false, port, undefined, { service }), socket);
});

test("E04 all three approved worker types may coexist", () => {
  const list = [worker, target("service_worker", "2"), page, target("shared_worker", "3")];
  assert.equal(pageSocket(list, false, port, undefined, { service }), socket);
});

test("E05 empty list cannot authorize a connection", () => {
  assert.throws(() => pageSocket([], false, port), /expected one page/);
});

test("E06 workers alone cannot authorize a connection", () => {
  assert.throws(() => pageSocket([worker], false, port, undefined, { service }), /expected one page/);
});

test("E07 two distinct blank pages are ambiguous even during discovery", () => {
  const list = [page, target("page", "2", "about:blank")];
  assert.throws(() => pageSocket(list, false, port, undefined, { pending: true }), /expected one page/);
});

test("E08 an external page cannot be selected or ignored", () => {
  const external = target("page", "2", "https://example.invalid/?token=secret");
  assert.throws(() => pageSocket([page, external], false, port), /expected one page/);
  assert.throws(() => pageSocket([external], false, port), /unexpected start URL/);
});

test("E09 repeated page IDs are reported", () => {
  assert.throws(() => pageSocket([page, { ...page }], false, port), /"duplicateId":true/);
});

test("E10 IDs must be unique across pages and workers", () => {
  assert.throws(() => pageSocket([page, { ...page, type: "worker" }], false, port), /duplicate ID/);
  assert.throws(() => pageSocket([page, worker, worker], false, port), /duplicate ID/);
});

test("E11 unknown types are rejected and diagnostics contain no target data", () => {
  const unknown = { ...worker, type: "https://example.invalid/?token=secret", title: "private" };
  assert.throws(() => pageSocket([page, unknown], false, port), error => {
    const summary = JSON.parse(error.message.slice(error.message.indexOf("{")));
    assert.deepEqual(summary, {
      reason: "unknown type", total: 2, aboutBlank: 1, duplicateId: false,
      types: { page: 1, worker: 0, service_worker: 0, shared_worker: 0, unknown: 1 },
      unknownDetails: [{ kind: "unrecognized", scheme: "http", source: "loopback", count: 1 }],
    });
    assert.doesNotMatch(error.message, /secret|private|https?:|ws:|\?|[a-f0-9]{32}/i);
    return true;
  });
});

test("E12 malformed lists and records fail before selection", () => {
  for (const list of [null, {}, "page", [null], [page, []], [page, 1], [{ ...page, id: 1 }],
    [{ ...page, webSocketDebuggerUrl: undefined }], [page, { ...worker, id: "" }],
    [page, { ...worker, type: ["worker"] }], [page, { ...worker, url: undefined }],
    [page, { ...worker, browserContextId: 7 }], [page, { ...worker, title: {} }]]) {
    assert.throws(() => pageSocket(list, false, port), /CDP target validation/);
  }
});

test("E13 reject substituted socket ports and target IDs without disclosing them", () => {
  for (const url of [socket.replace(String(port), "45322"), worker.webSocketDebuggerUrl]) {
    assert.throws(() => pageSocket([{ ...page, webSocketDebuggerUrl: url }], false, port), /invalid socket/);
  }
  assert.throws(() => pageSocket([page, { ...worker, webSocketDebuggerUrl: socket }], false, port),
    /invalid socket/);
});

test("E14 a new approved worker does not prevent verifying the same page before close", () => {
  assert.equal(pageSocket([worker, loaded], false, port, origin, pinned), socket);
  const local = { ...page, url: desktop + "/index.html" };
  const localWorker = { ...worker, url: desktop + "/assets/worker.js" };
  assert.equal(pageSocket([local, localWorker], true, port, desktop, pinned), socket);
  assert.throws(() => pageSocket([local, worker], true, port, desktop, pinned), /unexpected worker source/);
});

test("E15 a different valid ID and matching socket cannot replace the original page", () => {
  const replacement = target("page", "2", loaded.url);
  assert.throws(() => pageSocket([replacement], false, port, origin, pinned), /page changed/);
  assert.throws(() => pageSocket([target("page", "2", page.url)], false, port, undefined, pinned),
    /page changed/);
});

test("E16 a second page prevents close even when the original page is still present", () => {
  const extra = target("page", "2", "about:blank");
  assert.throws(() => pageSocket([loaded, worker, extra], false, port, origin, pinned), /expected one page/);
});

test("E17 only served local scripts qualify; worker sockets are optional but must match if present", () => {
  const { webSocketDebuggerUrl: endpoint, ...withoutSocket } = worker;
  for (const type of ["worker", "service_worker", "shared_worker"]) {
    for (const entry of [worker, withoutSocket]) {
      assert.equal(pageSocket([page, { ...entry, type }], false, port, undefined, pinned), socket);
    }
  }
  assert.throws(() => pageSocket([page, worker], false, port), /unexpected worker source/);
  for (const value of [null, undefined, 42, {}, [endpoint], "", socket, endpoint + "?secret",
    endpoint.replace("ws:", "wss:"), endpoint.replace("127.0.0.1", "localhost"),
    endpoint.replace(String(port), "45322"), endpoint.replace("/page/", "/browser/")]) {
    const invalid = { ...worker, webSocketDebuggerUrl: value };
    assert.throws(() => pageSocket([page, invalid], false, port, undefined, pinned), /invalid socket/);
  }
  const { webSocketDebuggerUrl, ...missing } = page;
  assert.throws(() => pageSocket([missing], false, port), /invalid socket/);
  for (const value of [null, 1, [webSocketDebuggerUrl], endpoint]) {
    assert.throws(() => pageSocket([{ ...page, webSocketDebuggerUrl: value }], false, port), /invalid socket/);
  }
});

function rejectWorker(url) {
  for (const type of ["worker", "service_worker", "shared_worker"]) {
    const entry = { ...worker, type, url };
    for (const validate of [
      () => pageSocket([page, entry], false, port, undefined, { pending: true, service }),
      () => pageSocket([loaded, entry], false, port, origin, pinned),
    ]) {
      assert.throws(validate, error => {
        assert.match(error.message, /unexpected worker source/);
        assert.doesNotMatch(error.message, /secret|:\/\/|\?|[a-f0-9]{32}/i);
        return true;
      });
    }
  }
}

test("E18 reject external HTTP and HTTPS workers", () => {
  for (const scheme of ["http", "https"]) rejectWorker(scheme + "://example.invalid/assets/worker.js");
});

test("E19 reject special worker schemes, including same-origin blob URLs", () => {
  for (const url of ["blob:" + worker.url, "data:text/javascript,secret", "chrome-extension://id/a.js",
    "file:///test.js", "javascript:secret", "about:blank", "ws://127.0.0.1:51731/assets/worker.js"]) {
    rejectWorker(url);
  }
});

test("E20 reject disguised origins, other ports and paths outside the served scripts", async () => {
  for (const base of ["http://localhost:51731", "http://127.0.0.1:51732", "http://127.0.0.1:" + port,
    origin + "@example.invalid", "http://127.0.0.1.invalid:51731", desktop]) {
    rejectWorker(base + "/assets/worker.js");
  }
  for (const path of ["/", "/index.html", "/assets/other.js", "/assets/worker.css", "//assets/worker.js",
    "/assets/../assets/worker.js", "/assets/%2e%2e/worker.js", "/assets/worker.js?token=secret",
    "/assets/worker.js#secret", "/assets/worker.js\n"]) rejectWorker(origin + path);
  const { events, finish } = lifecycle([loaded, { ...worker, url: origin + "/assets/other.js" }]);
  await assert.rejects(finish(), /unexpected worker source/);
  assert.deepEqual(events, ["verify", "list", "check", "list"]);
});

// Exercise the production finish method with no process, HTTP or CDP connection.
function lifecycle(afterCheck) {
  const events = [];
  let targets = [loaded];
  const session = pageSession({
    desktop: false, port, socket, service,
    async verifyBrowser() { await Promise.resolve(); events.push("verify"); },
    async listTargets() { events.push("list"); return targets; },
    control: {
      async read(command, timeout) { await Promise.resolve(); events.push([command, timeout]); return true; },
      get exit() { events.push("exit"); return Promise.resolve(0); },
    },
  });
  const finish = () => session.finish(origin, async () => {
    events.push("check");
    await Promise.resolve();
    targets = afterCheck;
  }, async () => { await Promise.resolve(); events.push("close"); });
  return { events, finish };
}

test("E21 changed page ID at final verification prevents close and exit confirmation", async () => {
  const { events, finish } = lifecycle([target("page", "2", loaded.url)]);
  await assert.rejects(finish(), /page changed/);
  assert.deepEqual(events, ["verify", "list", "check", "list"]);
});

test("E22 a second page during check blocks close and preserves a redacted reason", async () => {
  const { events, finish } = lifecycle([loaded, target("page", "2", "https://example.invalid/?secret")]);
  await assert.rejects(finish(), error => {
    assert.match(error.message, /expected one page/);
    assert.match(error.message, /"page":2/);
    assert.doesNotMatch(error.message, /secret|:\/\/|\?|[a-f0-9]{32}/i);
    return true;
  });
  assert.deepEqual(events, ["verify", "list", "check", "list"]);
});

test("E23 a local worker appearing during check permits one close followed by both exit checks", async () => {
  const { events, finish } = lifecycle([worker, loaded]);
  await finish();
  assert.deepEqual(events, ["verify", "list", "check", "list", "close", ["wait", 35000], "exit"]);
});

// One discovery sample per call. launch() owns the real polling loop and clock.
async function discovery(listTargets, pending = true) {
  return pageSocket(await listTargets(), false, port, undefined, { pending, service });
}

test("E24 empty pending sample then a valid page", async () => {
  assert.equal(await discovery(async () => []), undefined);
  assert.equal(await discovery(async () => [page]), socket);
});

test("E25 approved worker alone then a page alongside it", async () => {
  assert.equal(await discovery(async () => [worker]), undefined);
  assert.equal(await discovery(async () => [worker, page]), socket);
});

test("E26 final discovery sample without a page fails closed", async () => {
  for (const targets of [[], [worker]]) {
    const list = async () => targets;
    assert.equal(await discovery(list), undefined);
    await assert.rejects(discovery(list, false), /expected one page/);
  }
});

test("E27 unknown targets cannot be treated as pending", async () => {
  const unknown = { ...worker, type: "other" };
  await assert.rejects(discovery(async () => [unknown]), /unknown type/);
  await assert.rejects(discovery(async () => [page, unknown]), /unknown type/);
});

test("E28 two pages after an empty sample are still ambiguous", async () => {
  assert.equal(await discovery(async () => []), undefined);
  await assert.rejects(discovery(async () => [page, target("page", "2", loaded.url)]), /expected one page/);
});

test("E29 incomplete records and non-hex page IDs fail during discovery", async () => {
  await assert.rejects(discovery(async () => [{ type: "worker" }]), /invalid target/);
  await assert.rejects(discovery(async () => [target("page", "g", page.url)]), /invalid page ID/);
});

test("E30 reject duplicate IDs within both pending and final samples", async () => {
  const alias = target("worker", "a");
  const upper = target("shared_worker", "A");
  await assert.rejects(discovery(async () => [alias, upper]), /duplicate ID/);
  await assert.rejects(discovery(async () => [page, alias, upper], false), /duplicate ID/);
});

// Pin the actual discovery result. Only the browser data and I/O are synthetic.
async function discoveredSession(listTargets, initial = [page], browserUrl = ws + path) {
  const endpoint = await discovery(async () => initial);
  assert.equal(endpoint, socket);
  return pageSession({
    desktop: false, port, service, socket: endpoint, listTargets,
    async verifyBrowser() { browserSocket(record, browserUrl); },
    control: { async read() { return true; }, exit: Promise.resolve(0) },
  });
}

test("E31 attachment rejects a replacement page with its own valid socket", async () => {
  const session = await discoveredSession(async () => [target("page", "2", page.url)]);
  await assert.rejects(session.verify(), /page changed/);
});

test("E32 reject substituted browser and page endpoints at verification", async () => {
  const wrongBrowser = await discoveredSession(async () => assert.fail("unexpected list"), [page],
    ws + path.replace("abcd", "baad"));
  await assert.rejects(wrongBrowser.verify(), /Browser nonce mismatch/);
  const wrongPage = await discoveredSession(async () => [{ ...page, webSocketDebuggerUrl: ws + path }]);
  await assert.rejects(wrongPage.verify(), /invalid socket/);
});

test("E33 unchanged page ID cannot authorize a new socket port", async () => {
  const changed = { ...page, webSocketDebuggerUrl: socket.replace(String(port), "45322") };
  const session = await discoveredSession(async () => [changed]);
  await assert.rejects(session.verify(), /invalid socket/);
});

test("E34 unchanged socket cannot authorize a new page ID", async () => {
  const session = await discoveredSession(async () => [{ ...page, id: "2".repeat(32) }]);
  await assert.rejects(session.verify(), /invalid socket/);
});

test("E35 missing discovered page fails at the first attachment check", async () => {
  for (const remaining of [[], [worker]]) {
    const session = await discoveredSession(async () => remaining);
    await assert.rejects(session.verify(), /expected one page/);
  }
});

test("E36 approved workers can change without replacing the pinned page", async () => {
  const next = [target("shared_worker", "2"), page, target("service_worker", "3")];
  const session = await discoveredSession(async () => next, [page, worker]);
  await session.verify();
});

// Exercise the independent close-time checks even if the earlier navigation check passed.
async function afterNavigation(targets) {
  let current = [page];
  const session = await discoveredSession(async () => current);
  await session.verify();
  current = targets;
  const events = [];
  const finish = () => session.finish(origin, async () => events.push("check"), async () => events.push("close"));
  return { finish, events };
}

async function rejectNavigation(targets, reason) {
  const { finish, events } = await afterNavigation(targets);
  await assert.rejects(finish(), reason);
  assert.deepEqual(events, []);
}

test("E37 pinned page at an external URL fails the post-navigation check", async () => {
  await rejectNavigation([{ ...page, url: "https://example.invalid/" }], /unexpected page URL/);
});

test("E38 blank page retains its identity at the exact local root", async () => {
  const { finish, events } = await afterNavigation([loaded]);
  await finish();
  assert.deepEqual(events, ["check", "close"]);
});

test("E39 unapproved worker present after navigation blocks close", async () => {
  await rejectNavigation([loaded, { ...worker, url: origin + "/assets/unlisted.js" }], /unexpected worker source/);
});

test("E40 second page at attachment prevents subsequent work and completion", async () => {
  const session = await discoveredSession(async () => [page, target("page", "2", page.url)]);
  const events = [];
  await assert.rejects(sequence(false, async () => {
    await session.verify();
    events.push("navigate");
  }, () => events.push("complete")), /expected one page/);
  assert.deepEqual(events, []);
});

test("E41 second page still present after navigation blocks close", async () => {
  await rejectNavigation([loaded, target("page", "2", page.url)], /expected one page/);
});

test("E42 replacement page at the same local URL cannot inherit identity", async () => {
  await rejectNavigation([target("page", "2", loaded.url)], /page changed/);
});

// Change only the synthetic CDP responses at navigation. Production code orders the checks.
function navigationRun(targets, {
  version = ws + path, failAt, attachedUrl, finalAttachedUrl,
  documentUrl = origin + "/", finalDocumentUrl = documentUrl,
} = {}) {
  const events = [];
  let current = [page];
  let browserUrl = ws + path;
  let attachedAfterNavigation = attachedUrl;
  let attachedBeforeClose = finalAttachedUrl;
  async function step(name) {
    await Promise.resolve();
    events.push(name);
    if (failAt === name) throw Error("failed " + name);
  }
  function attachedInfo(urlOverride) {
    const currentPage = current.find(item => item?.type === "page");
    if (!currentPage) return null;
    return {
      type: "page",
      targetId: currentPage.id,
      url: urlOverride === undefined ? currentPage.url : urlOverride,
    };
  }
  const session = pageSession({
    desktop: false, port, service, socket: pageSocket(current, false, port),
    async verifyBrowser() {
      await step("browser");
      browserSocket(record, browserUrl);
    },
    async listTargets() { await step("targets"); return current; },
    control: {
      async read(command) { await step(command); return true; },
      get exit() { return step("exit").then(() => 0); },
    },
  });
  const run = () => sequence(false, async () => {
    await session.verify();
    await session.runPage({
      async navigate() {
        await step("navigate");
        current = targets;
        browserUrl = version;
      },
      waitReady: () => step("ready"),
      async checkPage() {
        await step("url");
        if (documentUrl !== origin + "/" && documentUrl !== origin + "/index.html") {
          throw Error("Unexpected document");
        }
      },
      async checkTarget(phase) {
        await step("attached");
        session.verifyAttached(attachedInfo(attachedAfterNavigation), phase);
      },
      runUI: () => step("ui"),
    });
    await step("finish");
    await session.finish(origin, async () => {
      await step("check");
      if (finalDocumentUrl !== origin + "/" && finalDocumentUrl !== origin + "/index.html") {
        throw Error("Unexpected document");
      }
      session.verifyAttached(attachedInfo(attachedBeforeClose), "application");
    }, () => step("close"));
  }, () => step("complete"));
  return { run, events };
}

const throughURL = ["browser", "targets", "navigate", "ready", "url"];
const throughList = [...throughURL, "browser", "targets"];

async function rejectBeforeUI(targets, reason, options, expected = throughList) {
  const { run, events } = navigationRun(targets, options);
  await assert.rejects(run(), reason);
  assert.deepEqual(events, expected);
}

test("G03-01 same page at the exact local URL reaches UI", async () => {
  const { run, events } = navigationRun([loaded]);
  await run();
  assert.equal(events.filter(name => name === "ui").length, 1);
  assert.equal(events.at(-1), "complete");
});

test("G03-02 a second page blocks UI before the first action", async () => {
  await rejectBeforeUI([loaded, target("page", "2", page.url)], /expected one page/);
});

test("G03-03 a replacement at the same URL cannot start UI", async () => {
  await rejectBeforeUI([target("page", "2", loaded.url)], /page changed/);
});

test("G03-04 external, wrong-port and lookalike page URLs block UI", async () => {
  for (const url of ["http://example.invalid/", "https://example.invalid/", "http://127.0.0.1:51732/",
    "http://127.0.0.1.invalid:51731/", origin + "/?x", "about:blank"]) {
    await rejectBeforeUI([{ ...page, url }], /unexpected page URL/);
  }
});

test("G03-05 unlisted scripts and unknown targets block UI", async () => {
  await rejectBeforeUI([loaded, { ...worker, url: origin + "/assets/other.js" }], /unexpected worker source/);
  await rejectBeforeUI([loaded, { ...worker, type: "other" }], /unknown type/);
});

test("G03-06 missing page cannot return to discovery after navigation", async () => {
  for (const targets of [[], [worker]]) await rejectBeforeUI(targets, /expected one page/);
});

test("G03-07 changed browser nonce stops before reading targets", async () => {
  await rejectBeforeUI([loaded], /Browser nonce mismatch/, { version: ws + path.replace("abcd", "baad") },
    [...throughURL, "browser"]);
});

test("G03-08 approved workers appearing at navigation allow UI", async () => {
  const { run, events } = navigationRun([
    worker, target("shared_worker", "2"), loaded, target("service_worker", "3"),
  ]);
  await run();
  assert.equal(events.indexOf("ui"), throughList.length + 1);
});

test("G03-09 navigation and URL precede full identity verification and first UI action", async () => {
  const { run, events } = navigationRun([loaded]);
  await run();
  assert.deepEqual(events, [...throughList, "attached", "ui", "finish", "browser", "targets",
    "check", "targets", "close", "wait", "exit", "complete"]);
});

test("G03-10 failed checks prevent UI, normal shutdown and completion", async () => {
  const changed = { ...loaded, webSocketDebuggerUrl: socket.replace(String(port), "45322") };
  await rejectBeforeUI([changed], /invalid socket/);
  await rejectBeforeUI([loaded, worker, worker], /duplicate ID/);
  await rejectBeforeUI([loaded], /failed url/, { failAt: "url" }, throughURL);
  await rejectBeforeUI([loaded], /failed attached/, { failAt: "attached" }, [...throughList, "attached"]);
});

function attachedSession(isDesktop = false) {
  return pageSession({
    desktop: isDesktop,
    port,
    socket,
    service: isDesktop ? undefined : service,
    async verifyBrowser() {},
    async listTargets() { return [page]; },
    control: { async read() { return true; }, exit: Promise.resolve(0) },
  });
}

function attachedInfo(url, overrides = {}) {
  return { type: "page", targetId: id, url, ...overrides };
}

test("G04-01 initial Edge target accepts only about:blank", () => {
  const session = attachedSession();
  assert.doesNotThrow(() => session.verifyAttached(attachedInfo("about:blank"), "initial"));
  assert.throws(() => session.verifyAttached(attachedInfo(origin + "/"), "initial"),
    /Unexpected initial attached target URL/);
  assert.throws(() => session.verifyAttached(attachedInfo("about:blank"), "application"),
    /Unexpected attached target URL/);
  assert.throws(() => attachedSession(true).verifyAttached(
    attachedInfo("about:blank"), "initial"), /Unexpected attached target URL/);
});

test("G04-02 application target accepts the exact local root for Edge and Desktop", () => {
  assert.doesNotThrow(() => attachedSession().verifyAttached(attachedInfo(origin + "/"), "application"));
  assert.doesNotThrow(() => attachedSession(true).verifyAttached(
    attachedInfo(desktop + "/"), "application"));
  assert.doesNotThrow(() => attachedSession(true).verifyAttached(
    attachedInfo(desktop + "/"), "initial"));
});

test("G04-03 application target accepts the exact index document for Edge and Desktop", () => {
  assert.doesNotThrow(() => attachedSession().verifyAttached(attachedInfo(origin + "/index.html"), "application"));
  assert.doesNotThrow(() => attachedSession(true).verifyAttached(
    attachedInfo(desktop + "/index.html"), "application"));
});

test("G04-04 a pinned target cannot navigate to an external URL", () => {
  const session = attachedSession();
  const secret = "https://example.invalid/path?token=do-not-log#secret";
  assert.throws(() => session.verifyAttached(attachedInfo(secret), "application"), error => {
    assert.equal(error.message, "Unexpected attached target URL");
    assert.doesNotMatch(error.message, /example|token|secret|https|[a-f0-9]{32}/i);
    return true;
  });
});

test("G04-05 attached target rejects a different local port and a changed pinned endpoint", () => {
  const session = attachedSession();
  assert.throws(() => session.verifyAttached(
    attachedInfo("http://127.0.0.1:51732/"), "application"), /Unexpected attached target URL/);
  const wrongEndpoint = pageSession({
    desktop: false, port, socket: socket.replace(String(port), "45322"), service,
    async verifyBrowser() {}, async listTargets() { return [page]; },
    control: { async read() { return true; }, exit: Promise.resolve(0) },
  });
  assert.throws(() => wrongEndpoint.verifyAttached(attachedInfo(origin + "/"), "application"),
    /Attached target identity mismatch/);
});

test("G04-06 attached target rejects lookalike and credential-ambiguous hosts", () => {
  const edge = attachedSession();
  for (const url of [
    "http://localhost:51731/",
    "http://127.0.0.1.invalid:51731/",
    "http://127.0.0.1:51731.evil/",
    "http://user@127.0.0.1:51731/",
  ]) assert.throws(() => edge.verifyAttached(attachedInfo(url), "application"),
    /Unexpected attached target URL/);
  assert.throws(() => edge.verifyAttached(attachedInfo(desktop + "/"), "application"),
    /Unexpected attached target URL/);
  const app = attachedSession(true);
  for (const url of [
    "http://tauri.localhost.invalid/",
    "http://tauri.localhost@evil.invalid/",
    "https://tauri.localhost/",
  ]) assert.throws(() => app.verifyAttached(attachedInfo(url), "application"),
    /Unexpected attached target URL/);
  assert.throws(() => app.verifyAttached(attachedInfo(origin + "/"), "application"),
    /Unexpected attached target URL/);
});

test("G04-07 attached target rejects queries, fragments and noncanonical paths", () => {
  const session = attachedSession();
  for (const url of [
    origin + "/?token=secret",
    origin + "/#fragment",
    origin + "/index.html?x=1",
    origin + "/index.html#x",
    origin + "//",
    origin + "/assets/app.js",
    origin + "/index.html/",
  ]) assert.throws(() => session.verifyAttached(attachedInfo(url), "application"),
    /Unexpected attached target URL/);
});

test("G04-08 attached target requires complete typed identity and an explicit phase", () => {
  const session = attachedSession();
  for (const value of [null, [], {}, { ...attachedInfo(origin + "/"), url: undefined },
    { ...attachedInfo(origin + "/"), url: null },
    { ...attachedInfo(origin + "/"), url: 42 },
    { ...attachedInfo(origin + "/"), url: {} },
    { ...attachedInfo(origin + "/"), targetId: 42 },
    { ...attachedInfo(origin + "/"), targetId: "not-an-id" },
    { ...attachedInfo(origin + "/"), type: "worker" },
  ]) assert.throws(() => session.verifyAttached(value, "application"), /Invalid attached target/);
  for (const phase of [undefined, null, "", "unknown"]) {
    assert.throws(() => session.verifyAttached(attachedInfo(origin + "/"), phase),
      /Invalid target verification phase/);
  }
});

test("G04-09 an invalid attached URL prevents the first UI operation", async () => {
  const { run, events } = navigationRun([loaded], {
    documentUrl: origin + "/",
    attachedUrl: "https://example.invalid/?token=secret",
  });
  await assert.rejects(run(), /Unexpected attached target URL/);
  assert.deepEqual(events, [...throughList, "attached"]);
  assert.equal(events.includes("ui"), false);
  assert.equal(events.includes("close"), false);
  assert.equal(events.includes("complete"), false);
});

test("G04-10 invalid attached URLs prevent normal close and completion", async () => {
  const navigationFailure = navigationRun([loaded], {
    documentUrl: origin + "/",
    attachedUrl: "https://example.invalid/navigation-secret",
  });
  await assert.rejects(navigationFailure.run(), /Unexpected attached target URL/);
  assert.equal(navigationFailure.events.includes("ui"), false);
  assert.equal(navigationFailure.events.includes("close"), false);
  assert.equal(navigationFailure.events.includes("complete"), false);

  const closeFailure = navigationRun([loaded], {
    documentUrl: origin + "/",
    finalDocumentUrl: origin + "/",
    finalAttachedUrl: "https://example.invalid/close-secret?token=secret",
  });
  await assert.rejects(closeFailure.run(), /Unexpected attached target URL/);
  assert.equal(closeFailure.events.includes("ui"), true);
  assert.equal(closeFailure.events.includes("close"), false);
  assert.equal(closeFailure.events.includes("wait"), false);
  assert.equal(closeFailure.events.includes("exit"), false);
  assert.equal(closeFailure.events.includes("complete"), false);
  assert.deepEqual(closeFailure.events.slice(-4), ["finish", "browser", "targets", "check"]);
});



test("D01 unknown target diagnostics group fixed labels without authorizing any target", () => {
  const extras = [
    target("other", "2", "edge://private-page/?token=secret"),
    target("other", "3", "edge://another-private-page/"),
    target("background_page", "4", "chrome-extension://private-extension/hidden.html"),
    target("iframe", "5", origin + "/private?secret"),
  ];
  assert.throws(() => pageSocket([page, ...extras], false, port, undefined, { service }), error => {
    const detail = JSON.parse(error.message.slice(error.message.indexOf("{")));
    assert.equal(detail.reason, "unknown type");
    assert.equal(detail.types.unknown, 4);
    assert.deepEqual(detail.unknownDetails, [
      { kind: "other", scheme: "edge", source: "browser-internal", count: 2 },
      { kind: "background_page", scheme: "chrome-extension", source: "extension", count: 1 },
      { kind: "iframe", scheme: "http", source: "application-origin", count: 1 },
    ]);
    assert.doesNotMatch(error.message, /private|secret|token|:\/\/|\?|[a-f0-9]{32}/i);
    return true;
  });
});

test("D02 unknown or malformed target data never reaches diagnostic output", () => {
  const extras = [
    target("secret-type", "2", "secret-scheme://private-host/"),
    target("other", "3", "https://user:secret@private-host.invalid/"),
    target("other", "4", ""),
    { ...target("other", "5", "file:///private/path"), type: { secret: true } },
  ];
  assert.throws(() => pageSocket([page, ...extras], false, port), error => {
    const detail = JSON.parse(error.message.slice(error.message.indexOf("{")));
    assert.equal(detail.reason, "invalid target");
    assert.deepEqual(detail.unknownDetails, [
      { kind: "unrecognized", scheme: "unrecognized", source: "other", count: 1 },
      { kind: "other", scheme: "https", source: "credential-url", count: 1 },
      { kind: "other", scheme: "missing", source: "missing", count: 1 },
      { kind: "invalid", scheme: "file", source: "file", count: 1 },
    ]);
    assert.doesNotMatch(error.message, /secret|private|:\/\/|[a-f0-9]{32}/i);
    return true;
  });
});

// Edge D1 observed one blank page and four extension background pages.
// The isolated launch switches are a request, never proof of target isolation.
const extensionPages = ["2", "3", "4", "5"].map((digit, i) =>
  target("background_page", digit, "chrome-extension://" + "abcd"[i].repeat(32) + "/private.html"));

test("D03 the observed five-target discovery stays blocked and redacted", () => {
  assert.throws(() => pageSocket([page, ...extensionPages], false, port, undefined,
    { pending: true, service }), error => {
    const detail = JSON.parse(error.message.slice(error.message.indexOf("{")));
    assert.equal(detail.reason, "unknown type");
    assert.equal(detail.total, 5);
    assert.equal(detail.aboutBlank, 1);
    assert.equal(detail.types.page, 1);
    assert.equal(detail.types.unknown, 4);
    assert.deepEqual(detail.unknownDetails, [
      { kind: "background_page", scheme: "chrome-extension", source: "extension", count: 4 },
    ]);
    assert.doesNotMatch(error.message, /private|:\/\/|[a-f0-9]{32}/i);
    return true;
  });
});

test("D04 a late extension blocks the pinned blank page and the loaded page", () => {
  assert.equal(pageSocket([page], false, port, undefined, pinned), socket);
  assert.throws(() => pageSocket([extensionPages[0], page], false, port, undefined, pinned), /unknown type/);
  assert.throws(() => pageSocket([loaded, extensionPages[0]], false, port, origin, pinned), /unknown type/);
});

test("D05 extensions appearing on navigation prevent UI, close and cleanup", async () => {
  const { run, events } = navigationRun([loaded, ...extensionPages]);
  await assert.rejects(run(), /unknown type/);
  for (const action of ["ui", "close", "wait", "exit", "complete"]) assert.ok(!events.includes(action));
});

test("D06 extension appearing during final verification prevents normal close", async () => {
  const events = [];
  let current = [loaded];
  const session = pageSession({
    desktop: false, port, service, socket,
    async verifyBrowser() { events.push("browser"); },
    async listTargets() { events.push("targets"); return current; },
    control: { async read(command) { events.push(command); return true; }, exit: 0 },
  });
  await assert.rejects(session.finish(origin, async () => {
    events.push("check");
    current = [loaded, extensionPages[0]];
  }, async () => { events.push("close"); }), /unknown type/);
  assert.deepEqual(events, ["browser", "targets", "check", "targets"]);
});
