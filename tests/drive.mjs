// Starts a real Fjord Ranger build with its own throwaway profile and drives it through the
// DevTools protocol: the pages as a user sees them, and the main process (only to answer the
// system's file dialogs). Used by packaged.mjs. Never touches the normal profile.
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const freePort = () =>
  new Promise((resolve, reject) => {
    const server = net.createServer().on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

export async function until(what, fn, ms = 20_000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    try {
      last = await fn();
      if (last) return last;
    } catch (error) {
      last = error;
    }
    await sleep(120);
  }
  throw new Error(`timed out: ${what}${last instanceof Error ? ` (${last.message})` : ""}`);
}

async function connect(url) {
  const ws = new WebSocket(url);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = () => reject(new Error("no devtools connection"));
  });
  let id = 0;
  const pending = new Map();
  const events = [];
  ws.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (!message.id) return void events.push(message);
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
  };
  ws.onclose = () => pending.forEach(({ reject }) => reject(new Error("closed")));
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      pending.set(++id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  /** runs a function there and returns its (awaited) result */
  const run = async (fn, ...args) => {
    const r = await send("Runtime.evaluate", { expression: `(${fn})(${args.map((a) => JSON.stringify(a)).join(",")})`, awaitPromise: true, returnByValue: true, includeCommandLineAPI: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  return { send, run, events, close: () => ws.close() };
}

/** a profile that is past the welcome screens, in offroad mode */
export function newProfile(dir, app = {}) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "app.json"), JSON.stringify({ name: "", environment: "blue-waters", mode: "offroad", dark: false, migrated: true, importOffered: true, ...app }));
  return dir;
}

// (chromium stops drawing in windows that others cover; several run side by side here, so that's off)
export async function launch(exe, { profile, env = {}, args = [] }) {
  const [pagePort, mainPort] = [await freePort(), await freePort()];
  const child = spawn(exe, [`--inspect=127.0.0.1:${mainPort}`, `--remote-debugging-port=${pagePort}`, "--disable-features=CalculateNativeWinOcclusion", ...args], {
    env: { ...process.env, ...env, FJORD_RANGER_USER_DATA: profile },
    stdio: "ignore",
  });
  let startError = null;
  child.on("error", (error) => (startError = error));
  const exited = new Promise((resolve) => child.on("exit", resolve));
  const targets = async (port) => {
    if (startError) throw startError;
    return (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  };
  const main = await connect((await until("main process", async () => (await targets(mainPort))[0]))?.webSocketDebuggerUrl);
  const find = (prefix) => async () => (await targets(pagePort)).find((t) => t.url.startsWith(prefix));
  const app = {
    pid: child.pid,
    main,
    /** the first tab, opened at an address */
    async open(url) {
      const tab = await until("a tab", find("fjord://"));
      const page = await connect(tab.webSocketDebuggerUrl);
      await page.send("Page.enable");
      await page.send("Log.enable");
      await page.send("Runtime.enable");
      if (!tab.url.startsWith(url)) await page.run((u) => void window.electron.page.navigate(u), url).catch(() => {});
      const plain = (u) => u.replace(/^(fjord:\/\/[a-z]+)\//, "$1");
      await until(url, async () => plain(await page.run(() => window.location.href)).startsWith(plain(url)));
      page.size = (width, height) => page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
      page.shot = async (file) => fs.writeFileSync(file, Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
      page.text = () => page.run(() => document.body.innerText);
      page.click = (label) =>
        until(`button "${label}"`, () =>
          page.run((l) => {
            const el = [...document.querySelectorAll("button, a, input[type=radio]")].find((b) => !b.disabled && (b.innerText?.trim().startsWith(l) || b.getAttribute("aria-label") === l || b.value === l));
            el?.click();
            return Boolean(el);
          }, label),
        );
      page.fill = (label, value) =>
        page.run(
          (l, v) => {
            const el = document.querySelector(`input[aria-label="${l}"], select[aria-label="${l}"]`);
            Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value").set.call(el, v);
            el.dispatchEvent(new Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
          },
          label,
          value,
        );
      return page;
    },
    /** what the next system file dialogs answer */
    dialogs: (save, open) =>
      main.run(
        (s, o) => {
          const { dialog } = process.mainModule.require("electron");
          dialog.showSaveDialog = async () => ({ canceled: !s, filePath: s });
          dialog.showOpenDialog = async () => ({ canceled: !o, filePaths: o ? [o] : [] });
        },
        save ?? null,
        open ?? null,
      ),
    /** quits like a user would; stops only this process if it doesn't */
    async quit() {
      await main.run(() => void setTimeout(() => process.mainModule.require("electron").app.quit(), 200)).catch(() => {});
      main.close(); // node waits for its debugger to leave before it ends
      const done = await Promise.race([exited.then(() => true), sleep(8000).then(() => false)]);
      if (!done && process.platform === "win32") execFileSync("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore" });
      return done;
    },
  };
  return app;
}
