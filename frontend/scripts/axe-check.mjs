import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const paths = process.argv.slice(2);
const browserExecutable = process.env.AXE_BROWSER;
const base = new URL(process.env.AXE_URL || "http://127.0.0.1:3000");
if (!browserExecutable || !["http:", "https:"].includes(base.protocol)
  || !["localhost", "127.0.0.1", "[::1]"].includes(base.hostname) || base.username || base.password) {
  throw new Error("Set AXE_BROWSER to a Chromium executable and AXE_URL to a local site.");
}
const origin = base.origin;
const targets = (paths.length ? paths : ["/", "/search", "/submit", "/login"]).map((path) => {
  const url = new URL(path, origin);
  if (url.origin !== origin) throw new Error("Only local routes on AXE_URL are allowed.");
  return url.href;
});
const axe = await readFile(new URL("../node_modules/axe-core/axe.min.js", import.meta.url), "utf8");
const profile = await mkdtemp(resolve(".axe-profile-"));
const browser = spawn(browserExecutable, [
  "--headless", "--remote-debugging-pipe", "--disable-background-networking", "--no-first-run",
  `--user-data-dir=${profile}`, "about:blank",
], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });

let id = 0;
let buffer = "";
const replies = new Map();
browser.stdio[4].setEncoding("utf8").on("data", (part) => {
  buffer += part;
  let end;
  while ((end = buffer.indexOf("\0")) !== -1) {
    const { id: reply, error, result } = JSON.parse(buffer.slice(0, end));
    buffer = buffer.slice(end + 1);
    replies.get(reply)?.(error, result);
  }
});
function call(method, params = {}, sessionId) {
  return new Promise((resolve, reject) => {
    const command = ++id;
    const timer = setTimeout(() => {
      replies.delete(command);
      reject(new Error(`${method} timed out`));
    }, 20_000);
    replies.set(command, (error, result) => {
      clearTimeout(timer);
      replies.delete(command);
      if (error) reject(new Error(`${method} failed`));
      else resolve(result);
    });
    browser.stdio[3].write(JSON.stringify({ id: command, method, params, sessionId }) + "\0");
  });
}
browser.on("error", () => {
  for (const reject of replies.values()) reject(true);
});

try {
  const { targetId } = await call("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params) => call(method, params, sessionId);
  await send("Page.enable");
  if (process.env.AXE_STAFF_SESSION) {
    await send("Network.setCookie", { name: "azt_session", httpOnly: true, url: origin, value: process.env.AXE_STAFF_SESSION });
  }
  const evaluate = async (expression) => {
    const reply = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (reply.exceptionDetails) throw new Error("Browser evaluation failed");
    return reply.result.value;
  };
  for (const scale of [1, 2]) {
    const width = 1280 / scale;
    await send("Emulation.setDeviceMetricsOverride", { width, height: 960 / scale, deviceScaleFactor: scale, mobile: false });
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    for (const url of targets) {
      const navigation = await send("Page.navigate", { url });
      if (navigation.errorText) throw new Error("Page did not load");
      const loaded = `document.readyState === 'complete' && location.href === ${JSON.stringify(url)}`;
      for (let i = 0; i < 100 && !await evaluate(loaded); i++) await delay(100);
      if (!await evaluate(loaded)) throw new Error("Page did not finish loading at the requested URL");
      await evaluate(axe);
      const result = await evaluate(`(async () => {
        await document.fonts.ready;
        const { violations } = await axe.run({ runOnly: { type: 'tag', values: [
          'wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'
        ] } });
        const largeEnough = (target) => {
          const { width, height } = target.getBoundingClientRect();
          return width >= 44 && height >= 44;
        };
        const smallControls = [...document.querySelectorAll('button, select, input, textarea, summary')]
          .filter(control => {
            const { width, height } = control.getBoundingClientRect();
            return width && height && !control.closest('[inert], [hidden]') && !largeEnough(control)
              && !Array.from(control.labels ?? []).some(largeEnough);
          }).length;
        return { violations: violations.map(({ id, nodes }) => ({ id, count: nodes.length })),
          smallControls, horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth };
      })()`);
      console.log(JSON.stringify({ path: new URL(url).pathname, width, scale, ...result }));
      if (result.violations.length || result.smallControls || result.horizontalOverflow) process.exitCode = 1;
    }
  }
} finally {
  if (browser.pid && browser.exitCode === null && !browser.signalCode) {
    const closed = new Promise((done) => browser.once("close", done));
    browser.kill();
    await closed;
  }
  await rm(profile, { recursive: true, force: true });
}
