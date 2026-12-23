// For selftests: runs a page's own main.js in Node against a stand-in CU, so a test clicks the page's buttons and reads
// what it shows. The stand-in answers over a stand-in serial port with replies the test gives it. Give it replies the
// firmware wrote (read from a CU, or written by the firmware's host-compiled code). A reply made up to suit the page
// can't show that the page and the firmware differ.
//
// The document is only as much as the pages use: elements by id from the page's index.html, with no layout or events
// beyond onclick. Check looks and layout in a browser.
import { readFileSync } from "node:fs";
import {
  FrameParser,
  STATUS_INVALID_CMD,
  STATUS_SUCCESS,
  makeFrame,
} from "./cu.js";

const tick = (ms) => new Promise((r) => setTimeout(r, ms));

function fakeDocument(html) {
  const byId = new Map();
  class Element {
    constructor(tag = "div") {
      Object.assign(this, { tag, value: "", className: "" });
      Object.assign(this, { hidden: false, disabled: false, children: [] });
      Object.assign(this, { dataset: {}, style: {}, scrollTop: 0 });
      this.classList = { toggle() {}, add() {}, remove() {} };
    }
    set id(v) {
      byId.set(v, this);
    }
    // Setting an element's text removes its children, as in a browser: the pages clear tables and lists that way.
    get textContent() {
      return this.text ?? "";
    }
    set textContent(v) {
      this.text = v;
      this.children = [];
    }
    get options() {
      return this.children;
    }
    append(...kids) {
      this.children.push(...kids);
      // a list starts on its first option
      if (this.tag === "select" && !this.value && kids.length)
        this.value = String(kids[0].value);
    }
    replaceChildren(...kids) {
      this.children = kids;
    }
    after() {}
    before() {}
    prepend() {}
    remove() {}
    click() {
      if (!this.disabled) return this.onclick?.();
    }
    addEventListener() {}
    setAttribute() {}
    scrollIntoView() {}
    querySelectorAll() {
      return [];
    }
  }
  for (const [tag, name] of html.matchAll(/<(\w+)[^>]*?\sid="[^"]+"[^>]*>/g)) {
    const el = new Element(name);
    el.id = tag.match(/\sid="([^"]+)"/)[1];
    el.value = tag.match(/\svalue="([^"]*)"/)?.[1] ?? "";
    el.hidden = /\shidden[\s>]/.test(tag);
  }
  for (const [, id, body] of html.matchAll(
    /<select[^>]*?\sid="([^"]+)"[^>]*>(.*?)<\/select>/gs,
  )) {
    const options = [...body.matchAll(/<option([^>]*)>/g)].map((o) => o[1]);
    const chosen = options.find((o) => /\sselected/.test(o)) ?? options[0];
    byId.get(id).value = chosen?.match(/value="([^"]*)"/)?.[1] ?? "";
  }
  return {
    body: new Element("body"),
    createElement: (tag) => new Element(tag),
    getElementById: (id) => byId.get(id) ?? null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
  };
}

// The stand-in CU. replies maps a command to its reply's data: bytes, or a function of the request's data. It answers a
// command it has no reply for with "invalid command", as the firmware does. cut(cmd, n) says whether to lose bytes
// from the nth reply to cmd (from 1).
export class ReplayCU {
  asked = {}; // how many times each command arrived
  constructor(replies, cut = () => false) {
    Object.assign(this, { replies, cut });
  }
  port() {
    const parser = new FrameParser();
    let out;
    return {
      open: async () => {},
      close: async () => {},
      readable: new ReadableStream({ start: (c) => void (out = c) }),
      writable: new WritableStream({
        write: (bytes) => {
          for (const { cmd, data } of parser.push(bytes))
            for (const piece of this.answer(cmd, data)) out.enqueue(piece);
        },
      }),
    };
  }
  answer(cmd, request) {
    const n = (this.asked[cmd] = (this.asked[cmd] ?? 0) + 1);
    const has = Object.hasOwn(this.replies, cmd);
    const reply = this.replies[cmd];
    const data = typeof reply === "function" ? reply(request) : reply;
    let frame = makeFrame(
      cmd,
      has ? STATUS_SUCCESS : STATUS_INVALID_CMD,
      data ?? new Uint8Array(0),
    );
    if (this.cut(cmd, n)) frame = frame.slice(0, -20);
    // in 64-byte pieces, as USB delivers it
    const pieces = [];
    for (let i = 0; i < frame.length; i += 64)
      pieces.push(frame.slice(i, i + 64));
    return pieces;
  }
}

// 3193's and 3168's reply over stream, as the firmware builds it (cmd_processor_lf_ia_log_read).
export const streamReply = (stream) => (request) => {
  const v = new DataView(request.buffer, request.byteOffset, request.length);
  const offset = v.getUint32(0, true);
  const max = request.length === 6 ? v.getUint16(4, true) : 4088;
  const bytes = stream.subarray(offset, offset + Math.min(max, 4088));
  const reply = new Uint8Array(8 + bytes.length);
  const w = new DataView(reply.buffer);
  w.setUint32(0, offset, true);
  w.setUint32(4, stream.length, true);
  reply.set(bytes, 8);
  return reply;
};

export const unhex = (s) => Uint8Array.from(Buffer.from(s, "hex"));

// Loads the page whose main.js is in dir (a file URL), with cu on its serial port. A process can load one page: the
// modules keep their state. Returns { $, click, plug }: click(id) presses a button and waits for its step to end, and
// plug(cu) puts another CU on the port for the next connect.
export async function openPage(dir, cu) {
  const doc = fakeDocument(readFileSync(new URL("index.html", dir), "utf8"));
  let current = cu;
  const globals = {
    document: doc,
    navigator: {
      userAgent: "",
      platform: "",
      serial: {
        requestPort: async () => current.port(),
        getPorts: async () => [],
        addEventListener() {},
      },
    },
    location: { hostname: "", pathname: "" },
    Worker: class {
      postMessage() {}
    },
    Option: class {
      constructor(text, value) {
        Object.assign(this, { textContent: text, value });
      }
    },
    HTMLAnchorElement: class {},
    HTMLButtonElement: class {},
    localStorage: { getItem: () => null, setItem() {} },
    confirm: () => true,
  };
  for (const [k, value] of Object.entries(globals))
    Object.defineProperty(globalThis, k, {
      value,
      configurable: true,
      writable: true,
    });
  await import(new URL("main.js", dir).href);
  const $ = (id) => doc.getElementById(id);
  return {
    $,
    click: async (id) => {
      if (!$(id)?.onclick) throw new Error(`the page has no ${id} button`);
      await $(id).click();
      await tick(0);
    },
    plug: (next) => void (current = next),
  };
}
