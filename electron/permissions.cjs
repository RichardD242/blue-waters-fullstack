// Website permissions, per environment: camera, microphone, location and notifications are asked
// for explicitly (the real requesting site is shown) and remembered per site. A few harmless ones
// are allowed; everything else is denied. Private mode and private tabs deny everything.
//   <userData>/<environment>/permissions.json   { "https://example.org": { camera: "allow", … } }

const { dialog } = require("electron");
const store = require("./store.cjs");

const MANAGED = ["camera", "microphone", "location", "notifications"];
const LABEL = { camera: "your camera", microphone: "your microphone", location: "your location", notifications: "to show notifications" };
// harmless and expected by normal websites (videos going full screen, games, copy buttons)
const ALWAYS = new Set(["fullscreen", "pointerLock", "clipboard-sanitized-write"]);

const originOf = (url) => {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) ? u.origin : null;
  } catch {
    return null;
  }
};

/** chromium's permission name (+ media types) -> our names */
function managedFor(permission, details) {
  if (permission === "media") {
    const types = details?.mediaTypes ?? [];
    const wanted = [];
    if (types.includes("video")) wanted.push("camera");
    if (types.includes("audio")) wanted.push("microphone");
    return wanted.length ? wanted : ["camera", "microphone"];
  }
  if (permission === "geolocation") return ["location"];
  if (permission === "notifications") return ["notifications"];
  return null;
}

const read = (key) => {
  const data = store.readData(key, "permissions", {});
  return data && typeof data === "object" ? data : {};
};

function get(key, origin) {
  return read(key)[origin] ?? {};
}

/** state: "allow" | "block" | "ask" (ask = forget the decision) */
function set(key, origin, name, state) {
  if (!MANAGED.includes(name) || !originOf(origin)) return;
  const all = read(key);
  const site = { ...(all[origin] ?? {}) };
  if (state === "ask") delete site[name];
  else site[name] = state === "allow" ? "allow" : "block";
  if (Object.keys(site).length) all[origin] = site;
  else delete all[origin];
  store.writeData(key, "permissions", all);
}

function clear(key) {
  store.writeData(key, "permissions", {});
}

/**
 * attach handlers to one persistent environment session.
 * getWindow() gives the parent window for the question; getKey() the environment's data key.
 */
function attach(ses, key, getWindow) {
  const pending = new Map(); // origin+names -> promise, so a page asking twice gets one question

  ses.setPermissionRequestHandler(async (contents, permission, callback, details) => {
    const origin = originOf(details?.requestingUrl ?? contents?.getURL?.() ?? "");
    if (ALWAYS.has(permission)) return callback(Boolean(origin));
    const names = managedFor(permission, details);
    if (!origin || !names) return callback(false); // unknown or unsafe: deny

    const saved = get(key, origin);
    if (names.every((n) => saved[n] === "allow")) return callback(true);
    if (names.some((n) => saved[n] === "block")) return callback(false);

    const id = `${origin}|${names.join(",")}`;
    if (!pending.has(id)) {
      const win = getWindow();
      const ask = dialog
        .showMessageBox(win ?? undefined, {
          type: "question",
          buttons: ["allow", "block"],
          defaultId: 1,
          cancelId: 1,
          title: "permission",
          message: `${new URL(origin).host} wants ${names.map((n) => LABEL[n]).join(" and ")}`,
          detail: origin,
          checkboxLabel: "remember for this site",
          checkboxChecked: true,
        })
        .then(({ response, checkboxChecked }) => {
          const allow = response === 0;
          if (checkboxChecked) for (const n of names) set(key, origin, n, allow ? "allow" : "block");
          return allow;
        })
        .catch(() => false)
        .finally(() => pending.delete(id));
      pending.set(id, ask);
    }
    callback(await pending.get(id));
  });

  ses.setPermissionCheckHandler((_contents, permission, requestingOrigin, details) => {
    if (ALWAYS.has(permission)) return true;
    const origin = originOf(requestingOrigin || details?.requestingUrl || "");
    const names = managedFor(permission, { mediaTypes: details?.mediaType ? [details.mediaType] : [] });
    if (!origin || !names) return false;
    const saved = get(key, origin);
    return names.every((n) => saved[n] === "allow");
  });
}

module.exports = { MANAGED, attach, get, set, clear, originOf };
