// Windows UI smoke test. All artifacts and browser state are private to this run.
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { workshop } from "./fixture.mjs";
import { launch, mode, prepare, safeEvent, sequence, serve } from "./browser-safety.mjs";

const prefix = mode(process.argv.slice(2));
const desktop = prefix === "desktop";
const baseline = prefix === "m0";
const results = { network: [], viewports: [] };
const run = prepare(prefix);
console.log("New output directory:", run.output);
try {
  await sequence(desktop, smoke, () => {
    run.write(prefix + "-metrics.json", JSON.stringify(results, null, 2));
    run.cleanup();
  });
  console.log(prefix, "UI smoke passed");
} catch (error) {
  console.error("Stopped. Do not reuse this run. Check tests/runtime.local and", run.output);
  throw error;
}

async function smoke(previous) {
  const restart = Boolean(previous);
  const server = desktop ? null : await serve(run.base, baseline);
  const origin = server?.origin ?? "http://tauri.localhost";
  const start = performance.now();
  const pending = new Map();
  const errors = [];
  let session, socket, id = 0;
  let rejected = false;
  function rejectTraffic(source) {
    if (rejected) return;
    rejected = true;
    try {
      const event = { event: "blocked", source, restart, observedAt: new Date().toISOString() };
      run.write(prefix + "-blocked.json", JSON.stringify(event));
    } catch {
      console.error("Could not write the redacted network incident");
    }
  }
  function cancelPending() {
    for (const waiter of pending.values()) waiter.reject(Error("CDP disconnected"));
    pending.clear();
  }
  function call(method, params = {}) {
    return new Promise((resolve, reject) => {
      if (rejected && method !== "Fetch.failRequest") throw Error("Unexpected network activity");
      const seq = ++id;
      const timer = setTimeout(() => {
        pending.delete(seq);
        reject(Error("CDP timeout: " + method));
      }, 12000);
      const finish = fn => value => {
        clearTimeout(timer);
        pending.delete(seq);
        fn(value);
      };
      const fail = finish(reject);
      pending.set(seq, { resolve: finish(resolve), reject: fail });
      try {
        socket.send(JSON.stringify({ id: seq, method, params }));
      } catch {
        fail(Error("CDP send failed"));
      }
    });
  }

  function receive({ data }) {
    const msg = JSON.parse(data);
    if (msg.id) {
      const waiter = pending.get(msg.id);
      if (msg.error) waiter?.reject(Error("CDP request failed, code " + msg.error.code));
      else waiter?.resolve(msg.result);
      return;
    }
    if (msg.method === "Runtime.exceptionThrown") errors.push("Page exception");
    if (msg.method === "Fetch.requestPaused") {
      const { requestId, request } = msg.params;
      const blocked = safeEvent(request.url, origin, request.method) === "blocked";
      // Never continue a request before checking the complete URL, including redirects.
      const reply = blocked ? call("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" })
        : call("Fetch.continueRequest", { requestId });
      reply.catch(() => errors.push("Network interception failed"));
      if (blocked) rejectTraffic(msg.method);
    }
    if (msg.method === "Network.requestWillBeSent" || msg.method === "Network.webSocketCreated") {
      const { request } = msg.params;
      const event = msg.method === "Network.webSocketCreated" ? "blocked"
        : safeEvent(request.url, origin, request.method);
      results.network.push(event);
      if (event === "blocked") rejectTraffic(msg.method);
    }
  }

  async function evaluate(expression) {
    const reply = await call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (reply.exceptionDetails) throw Error("Evaluation failed on test page");
    return reply.result.value;
  }
  async function checkTarget(phase) {
    const result = await call("Target.getTargetInfo");
    session.verifyAttached(result?.targetInfo, phase);
  }
  async function checkPage() {
    const url = await evaluate("location.href");
    assert.ok(url === origin + "/" || url === origin + "/index.html", "Unexpected document");
  }
  async function snapshot(name) {
    await checkPage();
    const { data } = await call("Page.captureScreenshot");
    run.write(prefix + "-" + name + ".png", Buffer.from(data, "base64"));
  }
  async function print(name) {
    await checkPage();
    const { data } = await call("Page.printToPDF", { preferCSSPageSize: true, printBackground: true });
    const pdf = Buffer.from(data, "base64");
    const pages = pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)?.length;
    run.write(prefix + "-" + name + ".pdf", pdf);
    console.log(name, pages, "page(s)");
    assert.equal(pages, 1);
  }
  try {
    session = await launch(run, desktop, previous);
    socket = new WebSocket(session.socket);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error("CDP connection timeout")), 5000);
      socket.onopen = () => { clearTimeout(timer); resolve(); };
      socket.onerror = () => { clearTimeout(timer); reject(Error("CDP connection failed")); };
    });
    socket.onclose = cancelPending;
    socket.onmessage = message => {
      try { receive(message); } catch {
        rejectTraffic("invalid-cdp-message");
        cancelPending();
      }
    };
    await session.verify();
    await call("Fetch.enable", { patterns: [{ urlPattern: "*", requestStage: "Request" }] });
    await call("Network.enable");
    await checkTarget("initial");
    await call("Runtime.enable");
    await call("Page.enable");
    await call("Network.setCacheDisabled", { cacheDisabled: true });
    await session.runPage({
      navigate: () => call("Page.navigate", { url: origin + "/" }),
      waitReady:()=>waitReady(true), checkPage, checkTarget,
      async runUI() {
        await evaluate("document.fonts.ready.then(() => true)");
        const elapsed = Math.round(performance.now() - start);
        if (restart) results.restartMs = elapsed;
        else results.readyMs = elapsed;
        if (!desktop) assert.ok(results.network.includes("local"));
        await waitReady();
        await exercise();
      },
    });
    assert.deepEqual(errors, []);
    assert.ok(!rejected);
    // The connection is pinned to this job's listener and was verified again
    // immediately before close. Never issue a close from a failure handler.
    await session.finish(origin, async () => {
      await checkTarget("application");
      await checkPage();
      assert.ok(!rejected);
      assert.deepEqual(errors, []);
    }, async () => {
      assert.ok(!desktop && !rejected);
      await call("Browser.close");
    });
    assert.ok(!rejected);
    assert.deepEqual(errors, []);
    return session.proof;
  } finally {
    cancelPending();
    socket?.close();
    session?.disconnect();
    server?.close();
  }

  async function waitReady(discovery=false) {
    for (let i = 0; i < 60; i++) {
      // M5 opens on the built-in passage chooser. Enter the existing sample
      // so the earlier geometry checks exercise the same fixture as before.
      if (await evaluate("!!document.querySelector('.chart path')")) return;
      if (await evaluate("!!document.querySelector('.phrasing .library .verse')")) {
        if(discovery)return;
        await evaluate("document.querySelector('.phrasing header button').click()");
      }
      await delay(100);
    }
    assert.fail("App did not load");
  }

  async function exercise() {
    if (restart) {
      await waitReady();
      assert.equal(await evaluate("document.documentElement.lang"), "en");
      assert.equal(await evaluate("document.querySelector('.app').dataset.density"), "compact");
      assert.equal(await evaluate("document.querySelector('.app').dataset.theme"), "dark");
      assert.equal(await evaluate("document.querySelector('.font-size output').textContent"), "16 px");
      assert.equal(await evaluate("document.querySelector('.chart svg').dataset.side"), "arc");
      assert.equal(await evaluate("!!document.querySelector('aside')"), false);
      assert.deepEqual(errors, []);
      console.log("WebView2 preferences survived process restart");
      return;
    }
    if (desktop) {
      // Native file IPC is deliberately excluded from visual smoke tests.
      results.memory = (await session.verify()).memory;
      // The initial process launch predates CDP. Observe a separate complete document reload.
      const previousRequests = results.network.length;
      await call("Page.reload", { ignoreCache: true });
      await delay(500);
      await waitReady();
      assert.ok(results.network.length > previousRequests);
    }
    async function resize(width, height = 820, deviceScaleFactor = 1) {
      await call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor, mobile: false });
      await delay(160);
      if (baseline) return;
      const state = await evaluate(`({
        page: document.documentElement.scrollWidth,
        tools: document.querySelector('.toolbar').scrollWidth,
        viewport: innerWidth
      })`);
      assert.ok(state.page <= width && state.tools <= width, JSON.stringify(state));
      results.viewports.push([width, height, deviceScaleFactor]);
    }
    async function verify(count) {
      await delay(150);
      const result = await evaluate("("+ (() => {
        const rows = [...document.querySelectorAll("tbody tr")];
        return [...document.querySelectorAll(".chart svg")].map(svg => {
          const y = svg.getBoundingClientRect().top;
          const paths = [...svg.querySelectorAll("path")].map(p => p.getAttribute("d").split(" "));
          return rows.every(row => {
            const box = row.getBoundingClientRect();
            const dx = svg.dataset.side === "arc" ? 0 : svg.getBoundingClientRect().width;
            return paths.some(p => Math.abs(+p[1] - dx) <= .5 &&
              Math.abs(+p[2] + y - box.top - box.height / 2) <= .5);
          });
        });
      }).toString() + ")()");
      assert.deepEqual(result, Array(count).fill(true));
    }

    const query = selector => "document.querySelector(" + JSON.stringify(selector) + ")";
    async function click(selector) {
      await evaluate(query(selector) + ".click()");
      await delay(80);
    }
    async function set(selector, value) {
      await evaluate(`{
        const input = ${query(selector)};
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), "value").set.call(input, ${JSON.stringify(value)});
        input.dispatchEvent(new Event(input.matches("select") ? "change" : "input", { bubbles: true }));
      }`);
      await delay(110);
    }
    async function press(key, code, modifiers = 0) {
      for (const type of ["keyDown", "keyUp"]) {
        const text = type === "keyDown" && key === "Enter" ? "\r" : undefined;
        await call("Input.dispatchKeyEvent", { type, key, text, windowsVirtualKeyCode: code, modifiers });
      }
      await delay(80);
    }
    async function visibleRows() {
      return evaluate(`Array.from(document.querySelectorAll('tbody tr')).filter(row => {
        const r = row.getBoundingClientRect();
        return r.top >= document.querySelector('main').getBoundingClientRect().top &&
          r.bottom <= Math.min(document.querySelector('footer').getBoundingClientRect().top,
            document.querySelector('.canvas').getBoundingClientRect().top + document.querySelector('.canvas').clientHeight);
      }).length`);
    }
    // Only the browser uses a mock adapter. The desktop test never reads user files.
    async function mockOpen(project) {
      assert.ok(!desktop, "No IPC mocks in WebView2");
      await evaluate(`window.isTauri = true; window.__TAURI_INTERNALS__ = {
        invoke: async (name, args) => {
          if (name === 'save_project') { window.saved = args.data; return true; }
          if (name === 'open_project') return ${JSON.stringify(JSON.stringify(project))};
        }
      }; true`);
      await click('.toolbar [aria-label="打开项目"]');
    }
    await resize(1280);
    await verify(2);
    if (baseline) {
      await mockOpen(workshop());
      await verify(2);
      results.completeRows = await visibleRows();
      await snapshot("workshop");
    } else {
      const theme = 'header select[aria-label="主题"]';
      const density = ".toolbar .density select";
      const language = 'header select[aria-label="界面语言"]';
      const column = ".toolbar .column";
      const table = "document.querySelector('table')";
      const pref = "JSON.parse(localStorage.getItem('scriptureflow.preferences.v1'))";
      async function fonts(zh, original, lang = "he") {
        const size = lang => evaluate("getComputedStyle(" + query("td[lang=" + lang + "]") + ").fontSize");
        assert.equal(await size("zh"), zh + "px");
        assert.equal(await size(lang), original + "px");
      }
      await fonts(18, 22);
      assert.equal(await evaluate("document.querySelector('td[lang=he]').textContent"), "אֲנִי הֹלֵךְ בַּדֶּרֶךְ");
      assert.equal(await evaluate("document.querySelector('[lang=he]').dir"), "rtl");
      results.tableTop = await evaluate(table + ".getBoundingClientRect().top");
      assert.ok(results.tableTop >= 145 && results.tableTop <= 165, String(results.tableTop));
      assert.equal(await evaluate("document.querySelector('aside').offsetWidth"), 200);
      assert.ok(await evaluate("document.querySelector('.sr-only').innerText.includes('让步')"));
      assert.equal(await evaluate("document.querySelectorAll('.sr-only').length"), 1);
      assert.ok(await evaluate(`Array.from(document.querySelectorAll("button")).filter(b=>b.querySelector("svg")&&!b.textContent.trim())
        .every(b=>b.title && b.getAttribute("aria-label"))`));
      await set(theme, "light");
      await snapshot("light");
      await set(theme, "dark");
      await click("aside button:last-of-type");
      await verify(2);
      await fonts(18, 19, "el");
      assert.equal(await evaluate("document.querySelector('td[lang=el]').textContent"), "ἀναγινώσκω τὸ βιβλίον");
      await snapshot("dark");
      if (!desktop) await print("greek");
      await click("aside button:nth-of-type(2)");
      await set(theme, "system");
      await call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });
      await set(density, "comfortable");
      await fonts(20, 25);
      await verify(2);
      await set(density, "compact");
      await fonts(16, 20);
      await verify(2);
      await snapshot("compact");
      await set(density, "standard");
      await resize(720, 520);
      assert.equal(await evaluate("!!document.querySelector('aside')"), false);
      await verify(2);
      assert.ok(await evaluate("document.querySelector('.canvas').scrollWidth > document.querySelector('.canvas').clientWidth"));
      await snapshot("narrow");
      await click(".toolbar button");
      assert.ok(await evaluate("!!document.querySelector('aside')"));
      await evaluate("document.querySelector('aside button').focus()");
      await press("Escape", 27);
      assert.ok(await evaluate("!document.querySelector('aside')"));
      await resize(1280);
      assert.ok(await evaluate("!!document.querySelector('aside')"));
      await call("Emulation.setEmulatedMedia", { features: [{name:"forced-colors", value:"active"}] });
      await press("Tab", 9);
      await evaluate("document.querySelector('.toolbar button').focus()");
      await delay(200);
      const contrast = await evaluate(`({
        active: matchMedia('(forced-colors:active)').matches,
        stroke: getComputedStyle(document.querySelector('.chart path')).stroke,
        label: getComputedStyle(document.querySelector('.chart text')).fill,
        paper: getComputedStyle(document.querySelector('.chart rect')).fill,
        dash: getComputedStyle(document.querySelector('.concession path')).strokeDasharray,
        focus: getComputedStyle(document.activeElement).outlineWidth
      })`);
      results.forcedColors = contrast;
      assert.ok(contrast.active && contrast.stroke !== contrast.paper && contrast.label !== contrast.paper &&
        contrast.dash !== "none" && parseFloat(contrast.focus) >= 2, JSON.stringify(contrast));
      await snapshot("forced-colors");
      await call("Emulation.setEmulatedMedia", { features: [{name:"prefers-color-scheme", value:"dark"}] });
      assert.equal(await evaluate("getComputedStyle(document.querySelector('.app')).colorScheme"), "dark");
      await call("Emulation.setEmulatedMedia", { features: [{name:"prefers-color-scheme", value:"light"}] });
      await evaluate("document.querySelector('header summary').focus()");
      await press("Enter", 13);
      assert.ok(await evaluate("document.querySelector('header details').open"));
      await press("Escape", 27);
      assert.equal(await evaluate("document.activeElement.tagName"), "SUMMARY");
      await press("F6", 117);
      assert.ok(await evaluate("!!document.activeElement.closest('.toolbar')"));
      await press("b", 66, 2);
      assert.ok(await evaluate("!document.querySelector('aside')"));
      await press("b", 66, 2);
      await press("+", 187, 2);
      assert.equal(await evaluate("document.querySelector('.font-size output').textContent"), "19 px");
      await press("0", 48, 2);
      await fonts(18, 22);
      const grip = await evaluate("document.querySelector('[role=separator]').getBoundingClientRect().toJSON()");
      const x = grip.x + grip.width / 2, y = grip.y + 10;
      async function mouse(type, dx, clickCount = 1) {
        await call("Input.dispatchMouseEvent", { type, x: x + dx, y, button: "left", clickCount });
        await delay(80);
      }
      await mouse("mousePressed", 0);
      await mouse("mouseMoved", 40);
      await mouse("mouseReleased", 40);
      assert.equal(await evaluate("document.querySelector('aside').offsetWidth"), 240);
      await mouse("mousePressed", 40, 2);
      await mouse("mouseReleased", 40, 2);
      assert.equal(await evaluate("document.querySelector('aside').offsetWidth"), 200);
      await evaluate("document.querySelector('[role=separator]').focus()");
      await press("ArrowRight", 39);
      assert.equal(await evaluate("document.querySelector('aside').offsetWidth"), 208);
      await press("Enter", 13);
      await set("header input[type=range]", "2.2");
      assert.equal(await evaluate("document.querySelector('td[lang=zh]').style.lineHeight"), "2.2");
      await set(column + " input[type=range]", "50");
      await click('.toolbar button[aria-label="增大字号"]');
      await verify(2);
      await click(column + " input");
      assert.equal(await evaluate("document.querySelectorAll('tbody td').length"), 8);
      await click(".toolbar .column:nth-of-type(2) input");
      assert.equal(await evaluate("document.querySelectorAll('tbody td').length"), 4);
      assert.ok(await evaluate("document.querySelector('.toolbar .column:nth-of-type(3) input').disabled"));
      for (const i of [1, 3, 2]) {
        await click(".toolbar .modes button:nth-child(" + i + ")");
        await verify(i === 2 ? 2 : 1);
      }
      await set(language, "en");
      await resize(720, 520, 2);
      await verify(2);
      await click(".toolbar .more summary");
      assert.ok(await evaluate("document.querySelector('.more .popover').getBoundingClientRect().left > 0"));
      await click(".toolbar .more summary");
      await resize(1280);
      await delay(300);
      const saved = await evaluate(pref);
      assert.equal(saved.language, "en");
      assert.deepEqual(saved.widths, [50, 105, 105]);
      await call("Page.reload", { ignoreCache: true });
      await delay(450);
      await waitReady();
      assert.deepEqual(await evaluate(pref), saved);
      assert.equal(await evaluate("document.documentElement.lang"), "en");
      assert.equal(await evaluate("document.querySelectorAll('tbody td').length"), 4);
      await click("header details:last-of-type button");
      await fonts(18, 22);
      assert.equal(await evaluate("document.documentElement.lang"), "zh-Hans");
      await call("Network.emulateNetworkConditions", {offline:true, latency:0, downloadThroughput:-1, uploadThroughput:-1});
      assert.equal(await evaluate("navigator.onLine"), false);
      for (const [w, h, scale] of [[800,600,1.25], [960,640,1.5], [1366,768,1.75], [1920,1080,2], [2560,1440,1]]) {
        await resize(w,h,scale);
        await verify(2);
      }
      await resize(1280);
      if (!desktop) {
        await print("hebrew");
        await evaluate(`window.__TAURI_INTERNALS__ = {invoke: async (cmd) => { window.lastCommand = cmd; return null; }};
          window.isTauri = true; window.print = () => window.lastCommand = 'print'; true`);
        for (const [key, code, mod, expected] of [["o",79,2,"open_project"],["S",83,10,"save_project"],["p",80,2,"print"]]) {
          await press(key, code, mod);
          assert.equal(await evaluate("window.lastCommand"), expected);
        }
        await verify(2);
        await mockOpen(workshop());
        await verify(2);
        assert.equal(await evaluate("document.querySelectorAll('.badge,.note').length"), 0);
        assert.equal(await evaluate("document.querySelectorAll('tbody tr').length"), 20);
        assert.equal(await evaluate("document.querySelectorAll('.chart svg g').length"), 36);
        await evaluate("document.activeElement.blur()");
        run.write("workshop.sflow", JSON.stringify(workshop()));
        results.completeRows = await visibleRows();
        await snapshot("workshop");
        await click('.toolbar [data-action="save"]');
        assert.deepEqual(JSON.parse(await evaluate("window.saved")), workshop());
        await mockOpen({schemaVersion: 9});
        assert.equal(await evaluate("document.querySelector('[role=status]').textContent"), "不支持此项目版本。");
        assert.equal(await evaluate("document.querySelector('h1').textContent"), workshop().title);
        await click("aside [aria-current=true]");
        await set(density, "compact");
        await verify(2);
        results.compactRows = await visibleRows();
        await snapshot("compact-long");
        await resize(720,520,1.25);
        await verify(2);
        results.scroll = await evaluate(`(async () => {
          const canvas = document.querySelector(".canvas");
          const start = performance.now();
          for (let i = 1; i <= 30; i++) {
            canvas.scrollTop = canvas.scrollHeight * i/30;
            canvas.scrollLeft = canvas.scrollWidth * i/30;
            await new Promise(requestAnimationFrame);
          }
          return {ms: Math.round(performance.now()-start), y: canvas.scrollTop, x: canvas.scrollLeft};
        })()`);
        assert.ok(results.scroll.y > 0 && results.scroll.x > 0);
        await verify(2);
        await snapshot("narrow-scrolled");
        for (let i = 0; i < 14; i++) await press("+",187,2);
        await verify(2);
        assert.equal(await evaluate("document.querySelector('.font-size output').textContent"), "30 px");
        await press("-",189,2);
        assert.equal(await evaluate("document.querySelector('.font-size output').textContent"), "29 px");
        // Use only the synthetic file bridge already installed by mockOpen().
        await resize(1280);
        await click(".new-passage");
        await click('.editions button:nth-child(2)');
        for (let i = 0; i < 50 && !await evaluate("!!document.querySelector('.verse bdi[lang=he]')"); i++) await delay(100);
        await resize(1128,638,1.5);
        await click(".navigator summary");
        assert.ok(await evaluate("document.querySelector('.navigator>label select').getBoundingClientRect().bottom <= document.querySelector('.pick-range').getBoundingClientRect().top"));
        await click(".navigator summary");
        await click(".verse");
        const original = await evaluate("document.querySelector('.verse bdi').textContent");
        const splitAt = original.indexOf(" ");
        assert.ok(splitAt > 1);
        await click(".reading-selection .primary");
        const parts = "Array.from(document.querySelectorAll('.phrase-row textarea'), t => t.value)";
        await evaluate("document.querySelector('.phrase-row textarea').focus()");
        await evaluate("document.activeElement.setSelectionRange(1, 1)");
        await press("Enter", 13);
        assert.deepEqual(await evaluate(parts), [original]);
        await evaluate(`document.activeElement.setSelectionRange(${splitAt}, ${splitAt})`);
        await press("Enter", 13);
        assert.deepEqual(await evaluate(parts), [original.slice(0, splitAt), original.slice(splitAt)]);
        await press("Tab", 9);
        assert.equal(await evaluate("document.querySelectorAll('.phrase-parent').length"), 1);
        await press("z", 90, 2);
        assert.equal(await evaluate("document.querySelectorAll('.phrase-parent').length"), 0);
        await press("y", 89, 2);
        await click(".phrasing header .primary");
        const savedPhrases = JSON.parse(await evaluate("window.saved"));
        assert.deepEqual(savedPhrases.analyses[0].links, [{ childId: "u2", parentId: "u1" }]);
        await click(".phrasing header button");
        await mockOpen(savedPhrases);
        assert.equal((await evaluate(parts)).join(""), original);
        assert.equal(await evaluate("document.querySelectorAll('.phrase-parent').length"), 1);
        await click('[data-grip="u2"]');
        assert.equal(await evaluate("document.querySelectorAll('.quick-draw').length"),0);
        await click('[data-grip="u2"]');
        assert.equal(await evaluate("document.querySelectorAll('.quick-relation').length"),1);
        await click('.quick-draw');
        assert.equal(await evaluate('document.querySelectorAll(".landing:not(:disabled)").length'),1);
        await click(".target-word");
        assert.equal(await evaluate("document.querySelectorAll('.dependency-lines g[data-kind=word]').length"),1);
        await click(".phrasing header .primary");
        assert.equal(JSON.parse(await evaluate("window.saved")).analyses[0].links[0].anchor.start,0);
        // M1.3: an independent word reference must not replace the parent.
        await click(".reference-action");
        await click(".phrase-row:has([data-unit='u2']) .target-word");
        await click(".phrase-row:has([data-unit='u1']) .target-word");
        await click(".phrasing header .primary");
        const combined = JSON.parse(await evaluate("window.saved")).analyses[0];
        assert.equal(combined.references.length,1);
        assert.equal(combined.links[0].arrow,"word");
        assert.equal(combined.references[0].to.start,0);
        assert.ok(combined.references[0].from.start>=splitAt);
        await click(".multi-action");
        await click(".phrase-row:has([data-unit='u1']) .number-tag");
        const stops = "Array.from(document.querySelectorAll('.phrase-row'), el=>Number(el.dataset.stop))";
        const beforeMove = await evaluate(stops);
        await click(".phrase-tools button:nth-child(3)");
        assert.deepEqual(await evaluate(stops),beforeMove.map(n=>n+1));
        await press("z",90,2);
        assert.deepEqual(await evaluate(stops),beforeMove);
        await click(".remove-ref");
        assert.equal(await evaluate("document.querySelectorAll('.phrase-parent').length"),1);
        // Check row annotations against the mock save result only.
        await click(".phrase-row:has([data-unit='u2']) .number-tag");
        if (!await evaluate("!!document.querySelector('.mark-panel')")) await click(".mark-toggle");
        await click(".mark-set.relation .mark-presets button");
        await click(".mark-set.category .mark-presets button");
        await click(".mark-colors button:nth-child(3)");
        await click(".stroke-options button:nth-child(2)");
        await click(".mark-heading button");
        await click(".phrasing header .primary");
        const marked = JSON.parse(await evaluate("window.saved")).analyses[0];
        assert.ok(marked.units.some(u=>u.marks?.relation && u.marks?.category));
        assert.equal(marked.links[0].style.pattern,"dash");
        assert.equal(marked.links[0].style.color,"#3064bc");
        assert.equal(marked.links[0].arrow,"word");
        results.phrasing = true;
        // M2 uses one logical tree for both diagrams and separate phrase annotations.
        await click(".module-switch button:nth-child(2)");
        await click(".logic-switch [data-view=both]");
        await click(".logic-row:first-child .logic-point");
        await click(".logic-row:nth-child(2) .logic-point");
        await click(".make-group");
        await click(".relation-option[data-value=purpose]");
        await click(".flip");
        await click(".bracket .logic-chip");
        assert.equal(await evaluate("document.querySelectorAll('.arc .logic-chip[aria-pressed=true]').length"),1);
        await click(".phrasing header .primary");
        const both = JSON.parse(await evaluate("window.saved")).analyses;
        assert.deepEqual(both[0],marked);
        const primary = both[1].nodes.find(n=>n.kind==="group");
        assert.equal(primary.relationId,"purpose");
        assert.deepEqual(primary.children.map(c=>c.role),["dependent","nucleus"]);
        results.logic = true;
        // Translations are sourced from the bundled books and never guessed at subverse level.
        await click(".parallel-tools [data-column=en]");
        for(let wait=0;wait<50&&!(await evaluate("!!document.querySelector('.aligned')"));wait++)await delay(100);
        await click(".aligned[data-lang=en]");
        await click(".confirm-cell");
        await click(".phrasing header .primary");
        const parallel=JSON.parse(await evaluate("window.saved"));
        assert.deepEqual(parallel.analyses[0],marked);
        assert.deepEqual(parallel.analyses[1].nodes,both[1].nodes);
        assert.deepEqual(parallel.analyses[1].alignments[0].unitIds,both[1].units.map(u=>u.id));
        assert.equal(parallel.analyses[1].alignments[0].confirmed,true);
        results.parallel = true;
        // Only the isolated test profile is used. Do not open native print or save dialogs.
        await click(".my-projects");
        await click(".store-now");
        for(let wait=0;wait<50&&!(await evaluate("!!document.querySelector('.sf-entry')"));wait++)await delay(100);
        assert.ok(await evaluate("!!document.querySelector('.sf-entry')"));
        await click(".library-window .dismiss");
        await click(".open-report");
        for(let wait=0;wait<50&&!(await evaluate("!!document.querySelector('.sheet.current svg')"));wait++)await delay(100);
        assert.ok(await evaluate("!!document.querySelector('.sheet.current svg text[direction=rtl]')"));
        await click(".report .dismiss");
        results.localPreview = true;
        await click(".locate-toggle");
        await set(".sf-find input","#2");
        await click(".sf-find button:nth-of-type(2)");
        assert.equal(await evaluate("document.querySelectorAll('.logic-row')[1].dataset.current"),"true");
        await click(".end-find");
        await click(".calm-toggle");
        assert.equal(await evaluate("document.querySelector('.phrasing').dataset.calm"),"true");
        await click(".calm-toggle");
        results.reading = true;
      } else {
        await set(density, "compact");
        await set(theme, "dark");
        await set(language, "en");
        await click(".toolbar .modes button:nth-child(3)");
        await press("b", 66, 2);
        await delay(600);
      }
    }
  }
}
