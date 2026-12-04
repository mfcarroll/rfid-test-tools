// Small helpers every tool page uses: the page's elements, its log, and sleeping that survives a hidden tab.

import { PAGE } from "./version.js";

// The page element with this id. Typed any: the pages look up inputs, selects and canvases by id.
/** @type {(id: string) => any} */
export const $ = (id) => document.getElementById(id);
export const nowS = () => (performance.timeOrigin + performance.now()) / 1000;
export const fmt = (v, d = 2) => (v >= 0 ? "+" : "") + v.toFixed(d);

// "+16.2 ± 0.7 ppm". Both numbers go to the ±'s first significant digit, or to its first two when that digit is
// 1, and never finer than 0.1 ppm.
export function fmtPm(value, sig) {
  let decimals = 1;
  if (sig > 0) {
    const exponent = Math.floor(Math.log10(sig));
    decimals = Math.max(
      0,
      Math.min(1, -exponent + (sig / 10 ** exponent < 2 ? 1 : 0)),
    );
  }
  return `${fmt(value, decimals)} ± ${sig.toFixed(decimals)} ppm`;
}

export function log(msg) {
  const el = $("log");
  el.textContent += `${new Date().toLocaleTimeString([], { hourCycle: "h23" })}  ${msg}\n`;
  el.scrollTop = el.scrollHeight;
}

// Sleep in a worker: a hidden tab throttles its own timers to once a minute, a worker's are not.
const worker = new Worker(
  URL.createObjectURL(
    new Blob(
      [
        "onmessage = (e) => setTimeout(() => postMessage(e.data.id), e.data.ms);",
      ],
      {
        type: "text/javascript",
      },
    ),
  ),
);
const sleepers = new Map();
let sleepId = 0;
worker.onmessage = (e) => {
  sleepers.get(e.data)?.();
  sleepers.delete(e.data);
};
export const sleep = (s) =>
  new Promise((r) => {
    const id = ++sleepId;
    sleepers.set(id, r);
    worker.postMessage({ id, ms: Math.max(0, s * 1000) });
  });

// iPhone and iPad browsers, Bluefy among them, are web views that drop a link's download, so the page shows the file
// instead. iPadOS says it is a Mac, and only its touch screen gives it away.
const IOS =
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export function saveJson(name, data) {
  const text = JSON.stringify(data, null, 1);
  if (IOS) return showSaveDialog(name, text);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// A dialog with the file's text, for a browser that can't download: Share sends it as a file where the browser can
// share files, Copy puts the text on the clipboard, and the text box lets a person select it by hand.
/** @param {string} name @param {string} text */
function showSaveDialog(name, text) {
  const dialog = document.createElement("dialog");
  dialog.className = "savefile";
  const h3 = document.createElement("h3");
  h3.textContent = name;
  const note = document.createElement("p");
  note.className = "note";
  note.textContent =
    "This browser can't download files. Copy the text and paste it into a note, an email or a file named as above.";
  const box = document.createElement("textarea");
  Object.assign(box, { readOnly: true, value: text, spellcheck: false });
  const status = document.createElement("span");
  status.className = "note";
  const row = document.createElement("div");
  row.className = "row gap-top";
  const button = (label, onclick, primary = false) => {
    const b = document.createElement("button");
    Object.assign(b, { type: "button", onclick });
    if (primary) b.className = "primary";
    b.textContent = label;
    return b;
  };
  const copy = button(
    "Copy",
    async () => {
      try {
        await navigator.clipboard.writeText(text);
        status.textContent = "Copied";
      } catch {
        box.focus();
        box.setSelectionRange(0, text.length);
        status.textContent = document.execCommand("copy")
          ? "Copied"
          : "Selected: use Copy in the text menu";
      }
    },
    true,
  );
  row.append(copy);
  const file = new File([text], name, { type: "application/json" });
  if (navigator.canShare?.({ files: [file] }))
    row.append(
      button("Share", () =>
        navigator.share({ files: [file] }).catch((e) => {
          if (e.name !== "AbortError") status.textContent = e.message;
        }),
      ),
    );
  row.append(
    button("Close", () => dialog.close()),
    status,
  );
  dialog.append(h3, note, box, row);
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
  log(`${name}: shown for copying, since this browser can't download`);
}

// The Connect step's heading, instructions and button, in the page's <div id="connectcard">. device names what to
// connect ("Chameleon Ultra") and short names it on the button ("CU"). prepare says what to plug in and close first.
// needs says which browsers work. extra adds a sentence of the page's own. cli says the page has a command-line version
// further down.
/** @param {{ device: string, short: string, prepare: string, needs?: string, extra?: string, cli?: boolean }} card */
export function connectCard({
  device,
  short,
  prepare,
  needs = "This page needs Chrome or Edge on a computer.",
  extra = "",
  cli = false,
}) {
  const note =
    `${prepare} ${needs}` +
    (cli ? " The command-line version is further down." : "") +
    (extra ? ` ${extra}` : "");
  const h2 = document.createElement("h2");
  h2.textContent = `Connect your ${device}`;
  const p = document.createElement("p");
  p.className = "note";
  p.textContent = note;
  const row = document.createElement("div");
  row.className = "row gap-top";
  const button = document.createElement("button");
  Object.assign(button, { id: "connect", className: "primary" });
  button.textContent = `Connect ${short}`;
  const info = document.createElement("span");
  Object.assign(info, { id: "connectinfo", className: "note" });
  row.append(button, info);
  $("connectcard").replaceChildren(h2, p, row);
}

// "2026-11-20 07:31 UTC", from an ISO 8601 time.
/** @param {string} iso */
export const utcTime = (iso) =>
  new Date(iso).toISOString().slice(0, 16).replace("T", " ") + " UTC";

// The page's <footer>: what happens to the device's data, and the page's version, "Page 142 (55f9bc7, 2026-11-20
// 17:05 UTC)". On <owner>.github.io/<repo>/ the hash links to the commit.
export function showFooter() {
  const privacy = document.createElement("p");
  privacy.textContent =
    "The page sends your device's data nowhere: it stays in this browser until you press Copy or Download.";
  const version = document.createElement("p");
  $("footer").replaceChildren(privacy, version);
  if (!PAGE) {
    version.textContent = "This copy of the page has no version number.";
    return;
  }
  const owner = location.hostname.match(/^([\w-]+)\.github\.io$/)?.[1];
  const repo = location.pathname.split("/")[1];
  const hash = document.createElement(owner && repo ? "a" : "span");
  if (hash instanceof HTMLAnchorElement)
    hash.href = `https://github.com/${owner}/${repo}/commit/${PAGE.commit}`;
  hash.textContent = PAGE.commit.slice(0, 7);
  version.append(`Page ${PAGE.number} (`, hash, `, ${utcTime(PAGE.time)})`);
}

// Says so on #connectinfo and in the log if the browser has no Web Serial.
export function hasWebSerial() {
  if ("serial" in navigator) return true;
  // A Chameleon page has the #link list, and this browser may still reach the CU over Bluetooth.
  const msg =
    $("link") && "bluetooth" in navigator
      ? "This browser can't reach USB devices. Connect over Bluetooth instead."
      : "This browser can't reach USB devices. Use Chrome or Edge on a computer.";
  if ($("connectinfo")) $("connectinfo").textContent = msg;
  log(msg);
  return false;
}

// Shows a page state. <main id="app"> takes the state, and the page's CSS shows the parts for it. Each item of the
// progress list (.steps li, in order) takes its class from the state's row in rows: "current", "done" or "". An
// item the row leaves out gets "".
export function showState(state, rows) {
  $("app").dataset.state = state;
  const row = rows[state];
  document
    .querySelectorAll(".steps li")
    .forEach((li, i) => (li.className = row[i] ?? ""));
}

export function setDisabled(ids, disabled) {
  for (const id of ids) $(id).disabled = disabled;
}

// Runs a page's steps one at a time. run(what, fn) ignores a click while a step is running, and logs a step that
// fails. onBusy(true) runs before each step and onBusy(false) after it.
/** @param {(busy: boolean) => void} [onBusy] */
export function oneAtATime(onBusy = () => {}) {
  let busy = false;
  return {
    isBusy: () => busy,
    run: async (what, fn) => {
      if (busy) return;
      busy = true;
      onBusy(true);
      try {
        await fn();
      } catch (e) {
        log(`${what} failed: ${e.message}`);
      } finally {
        busy = false;
        onBusy(false);
      }
    },
  };
}

// Tabs: buttons with role="tab" and aria-controls naming their panel. Arrow keys move between them.
export function bindTabs() {
  const tabs = [...document.querySelectorAll('[role="tab"]')].map(
    (t) => /** @type {HTMLElement} */ (t),
  );
  const select = (tab) => {
    for (const t of tabs) {
      const on = t === tab;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      $(t.getAttribute("aria-controls")).hidden = !on;
    }
  };
  tabs.forEach((tab, i) => {
    tab.onclick = () => select(tab);
    tab.onkeydown = (e) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!step) return;
      const next = tabs[(i + step + tabs.length) % tabs.length];
      select(next);
      next.focus();
    };
  });
  if (tabs.length) select(tabs[0]);
}

// Copy buttons: each copies the text of the element just before it.
export function bindCopyButtons() {
  for (const button of document.querySelectorAll("button.copy")) {
    if (!(button instanceof HTMLButtonElement)) continue;
    button.onclick = async () => {
      try {
        await navigator.clipboard.writeText(
          button.previousElementSibling.textContent,
        );
        button.textContent = "Copied";
      } catch {
        // no clipboard access: select the text so a copy shortcut finishes the job
        getSelection().selectAllChildren(button.previousElementSibling);
        button.textContent = "Selected";
      }
      setTimeout(() => (button.textContent = "Copy"), 1500);
    };
  }
}
