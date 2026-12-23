// node selftest.mjs: checks loop.js on made-up layouts, then runs the page against a simulated CU. Never put a real card's bits here: the repo is public.
import assert from "node:assert/strict";
import * as L from "./loop.js";
import * as M from "./modes.js";
import { ReplayCU, openPage } from "../common/replay.mjs";

let seed = 7;
const rand = () => (seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32;
const bitsOf = (n) => Array.from({ length: n }, () => (rand() < 0.5 ? 0 : 1));

// The 7-block shape: 32 zeros, 4 ones, 94 Manchester data bits, sent as blocks 1-7 starting at the ones.
function blocksOf(layout) {
  const loop = L.loopBits(layout);
  const turned = [...loop.slice(layout.zeros), ...loop.slice(0, layout.zeros)];
  const blocks = [];
  for (let i = 0; i < turned.length; i += 32)
    blocks.push(L.hex(turned.slice(i, i + 32)));
  return blocks;
}

let checked = 0;
for (let t = 0; t < 300; t++) {
  const data = bitsOf(94);
  // a frame whose last data bit is 1 ends in 10, so a zero sits just before the zero run
  const layout = { zeros: 32, ones: 4, manchester: true, data };
  const blocks = blocksOf(layout);
  assert.equal(blocks.length, 7);
  const found = L.fromBlocks(blocks);
  assert.deepEqual(found, layout, `turn ${t}`);
  const bytes = L.encode(layout);
  assert.equal(bytes.length, 16);
  assert.deepEqual(L.decode(bytes), layout);
  assert.deepEqual(L.parseBits(L.hex(data), "hex", 94), data);
  assert.deepEqual(L.parseBits(data.join(""), "bin"), data);
  checked++;
}

// Plain bits, other run lengths
for (let t = 0; t < 100; t++) {
  const layout = {
    zeros: 8 + Math.floor(rand() * 40),
    ones: 1 + Math.floor(rand() * 6),
    manchester: rand() < 0.5,
    data: bitsOf(1 + Math.floor(rand() * 96)),
  };
  if (L.problem(layout)) continue;
  assert.deepEqual(L.decode(L.encode(layout)), layout);
  checked++;
}

assert.equal(
  L.loopLength({ zeros: 32, ones: 4, manchester: true, data: bitsOf(94) }),
  224,
);
assert.match(
  L.problem({ zeros: 32, ones: 4, manchester: true, data: bitsOf(97) }),
  /up to 96/,
);
assert.match(
  L.problem({ zeros: 200, ones: 4, manchester: true, data: bitsOf(40) }),
  /up to 256/,
);
assert.throws(() => L.parseBits("12xz", "hex"), /hex takes/);
assert.throws(() => L.parseBits("012", "bin"), /binary takes/);
assert.deepEqual(L.parseBits("00000000", "hex").length, 32);
assert.throws(() => L.fromBlocks(["00000000", "1234"]), /block 2/);

// ---------------------------------------------------------------- the page

// Eight slots, with the parts of the slot commands the page relies on. A loop or an HF enable reaches the antenna only
// when its slot loads, which selecting the slot does. The replies' layouts are ../common/fsk.js's and
// ../common/slots.js's. Reading them from a CU is a bench check, not this one's.
class SlotCU extends ReplayCU {
  active = 0;
  slots = Array.from({ length: 8 }, () => ({
    hf: 0,
    lf: 0,
    hfOn: false,
    lfOn: false,
    hfLive: false,
    card: null,
    preset: 0xff,
    fields: 0,
    nick: "",
  }));
  constructor() {
    super({});
    const now = () => this.slots[this.active];
    const type = (d) => (d[1] << 8) | d[2];
    this.replies = {
      1003: (d) => this.load(d[0]),
      1004: (d) => void (this.slots[d[0]].lf = type(d)),
      1005: (d) => void (this.slots[d[0]].card = new Uint8Array(16).fill(9)),
      1006: (d) => {
        this.slots[d[0]][d[1] === 2 ? "hfOn" : "lfOn"] = !!d[2];
      },
      1007: (d) => {
        this.slots[d[0]].nick = new TextDecoder().decode(d.slice(2));
      },
      1008: (d) => new TextEncoder().encode(this.slots[d[0]].nick),
      1009: () => {},
      1017: () => new TextEncoder().encode("v2.3.0-47-ga9303c9"),
      1019: () =>
        Uint8Array.from(
          this.slots.flatMap((s) => [s.hf >> 8, s.hf, s.lf >> 8, s.lf]),
        ),
      1021: (d) => void (this.slots[d[0]].nick = ""),
      1023: () => Uint8Array.from(this.slots.flatMap((s) => [s.hfOn, s.lfOn])),
      1024: (d) => {
        Object.assign(this.slots[d[0]], { lf: 0, lfOn: false, card: null });
      },
      3120: (d) => {
        if (d.length === 2) {
          this.slots[d[0]].preset = d[1];
          if (d[0] === this.active) this.load(d[0]);
        } else if (d[0] === 0xc1) for (const s of this.slots) s.fields = 0;
        return this.presets();
      },
      3130: () => new Uint8Array(382).fill(2, 0, 1),
      5000: (d) => void (now().card = d.slice()),
      5001: () => Uint8Array.from([0, 100, ...now().card]),
      5090: (d) => void (now().card = d.slice()),
      5091: () => now().card ?? new Uint8Array(0),
    };
  }
  load(slot) {
    this.active = slot;
    this.slots[slot].hfLive = this.slots[slot].hfOn;
  }
  presets() {
    const d = [1, this.active, 0, 0, ...Array(10).fill(0), 14];
    d.push(...Array(14).fill(0));
    for (const s of this.slots) {
      const plays = s.preset !== 0xff ? s.preset : s.lf === 290 ? 8 : 0;
      d.push(s.preset, plays, s.lf >> 8, s.lf & 255, s.fields >> 8);
      d.push(s.fields & 255, ...Array(12).fill(0));
    }
    return Uint8Array.from(d);
  }
}

const cu = new SlotCU();
Object.assign(cu.slots[1], { lf: 100, lfOn: true, card: Uint8Array.of(1, 2) });
Object.assign(cu.slots[4], { lf: 100, lfOn: true, card: Uint8Array.of(3, 4) });
for (const i of [4, 7])
  Object.assign(cu.slots[i], { hf: 1001, hfOn: true, hfLive: true });
const before = structuredClone(cu.slots);

let saved = null;
const realURL = globalThis.URL.createObjectURL;
globalThis.URL.createObjectURL = (b) => {
  if (b.type === "application/json") saved = b;
  return "";
};
const pg = await openPage(new URL("./", import.meta.url), cu);
let asked = "";
globalThis.confirm = (m) => ((asked = m), true);
const { $ } = pg;
const rows = (id) =>
  $(id).children.map((tr) =>
    tr.children.map((td) => {
      const [c] = td.children;
      if (!c) return td.textContent;
      if (c.tag === "select")
        return c.options.find((o) => o.value === c.value).textContent;
      return c.checked;
    }),
  );

await pg.click("connect");
assert.equal($("app").dataset.state, "ready");
assert.deepEqual(rows("plan"), [
  [false, "1", "empty", "–", "–"],
  [false, "2", "EM410x", "–", "–"],
  [false, "3", "empty", "–", "–"],
  [false, "4", "empty", "–", "–"],
  [true, "5", "EM410x — will be replaced", "on", "Normal"],
  [true, "6", "empty", "–", "Fresh start"],
  [true, "7", "empty", "–", "Active drive"],
  [true, "8", "empty", "on", "Auto"],
]);

// With no loop entered, the page says so and leaves the slots alone.
await pg.click("apply");
assert.match($("planinfo").textContent, /Enter the loop's data bits/);
assert.deepEqual(cu.slots, before);

const made = { zeros: 32, ones: 4, manchester: true, data: bitsOf(94) };
$("blocks").value = blocksOf(made).join(" ");
await pg.click("useBlocks");
assert.equal($("src").value, "page");
$("hfoff").checked = true;
await pg.click("apply");
assert.match(asked, /loop entered above into slots 5, 6, 7, 8/);
assert.match(asked, /replaces the LF card in slot 5 \(EM410x\)/);
assert.match($("planinfo").textContent, /^Done\. Slot 5 is active/);
assert.equal(cu.active, 4);
M.MODES.forEach((m, i) => {
  const s = cu.slots[4 + i];
  assert.deepEqual(
    L.decode(s.card),
    L.decode(L.encode(L.fromBlocks(blocksOf(made)))),
  );
  assert.equal(s.preset, m.preset);
  assert.equal(s.nick, `Loop: ${m.name}`);
  assert.ok(s.lfOn && !s.hfOn && !s.hfLive, `slot ${5 + i} HF off`);
});
assert.deepEqual(cu.slots.slice(0, 4), before.slice(0, 4));

// Another choice: slot 2 as well, from a slot that holds the loop, with HF left as it is.
$("src").value = "4";
const use = $("plan").children[1].children[0].children[0];
use.checked = true;
use.onchange();
const mode = $("plan").children[1].children[4].children[0];
mode.value = String(0x10);
mode.onchange();
assert.equal(rows("plan")[1][4], "Fresh start");
const backup = JSON.parse(await saved.text());
await pg.click("apply");
assert.equal(cu.slots[1].preset, 0x10);
assert.deepEqual(cu.slots[1].card, cu.slots[4].card);

// The test, the reader's fields, and the results
await pg.click("toTest");
assert.equal($("app").dataset.state, "run");
cu.slots[5].fields = 7;
await pg.click("readResults");
assert.equal($("app").dataset.state, "done");
assert.deepEqual(rows("slots")[5].slice(1, 5), [
  "6",
  "FSK2a loop",
  "Fresh start",
  "7",
]);
assert.deepEqual(rows("slots")[0].slice(1, 5), ["1", "empty", "–", "0"]);

// Restore puts the first backup's slots back, HF included.
$("restorefile").files = [{ text: async () => JSON.stringify(backup) }];
await $("restorefile").onchange();
for (const [i, s] of cu.slots.entries()) {
  assert.equal(s.lf, before[i].lf, `slot ${i + 1} type`);
  assert.equal(s.hfOn, before[i].hfOn, `slot ${i + 1} HF`);
  assert.equal(s.preset, before[i].preset, `slot ${i + 1} mode`);
  if (s.lf) assert.deepEqual(s.card, before[i].card);
}
globalThis.URL.createObjectURL = realURL;
console.log(
  `ok: ${checked} layouts, and the page's setup, results and restore`,
);
process.exit(0);
