// node selftest.mjs: checks auto.js's 3130 parser on a made-up reply in the test firmware's layout (exp/printer-u1-test
// 8c6c0c45, lf_tag_em_quick_status()): version 2, the quick-trim part, then the test records 0x51 to 0x5D.
import assert from "node:assert/strict";
import * as A from "./auto.js";

const out = [];
const u8 = (x) => out.push(x & 0xff);
const u16 = (x) => (u8(x >> 8), u8(x));
const u32 = (x) => (u16(x >>> 16), u16(x));

u8(2); // version
u8(0); // active slot
for (let i = 0; i < 8; i++) {
  u8(i === 0 ? 0xd7 : 0xff);
  u8(i === 0 ? 1 : 0); // learned
  u8(0); // have_last
  u32(i === 0 ? 20850 : 0); // +2085.0 ppm
  u32(0);
  u16(0);
  for (let k = 0; k < 7; k++) u16(0);
}
u32(0); // fields recorded
for (let k = 0; k < 8 * 20; k++) u8(0);
// 0x51 .. 0x59, as the firmware writes them
(u8(0x51), u8(0), u8(0));
for (let k = 0; k < 6; k++) u16(0);
u8(0x52);
for (let k = 0; k < 6; k++) u16(0);
(u8(0), u16(0), u32(0), u32(0));
u8(0x53);
for (let k = 0; k < 4; k++) u16(0);
(u8(0x56), u16(0));
(u8(0x57), u8(0), u8(0), u16(5), u16(7), u16(3)); // stock, U1, swaps
(u8(0x58), u16(0), u16(0));
(u8(0x59), u16(0));
// 0x5B: 3 fields ended, kept at slots 0..2 of 16; read from (total + i) % 16, oldest first
(u8(0x5b), u32(3));
const log = [];
for (let k = 0; k < 16; k++) log.push([0, 0, 0]);
log[0] = [1 | (3 << 2) | (1 << 4), 126, 0]; // started on U1, both start points, 1 swap
log[1] = [2, 127, 160]; // started on stock, a stock turn trimmed
log[2] = [1 | (1 << 3), 125, 161]; // the second start point
for (let i = 0; i < 16; i++) {
  const [f, ms, gap] = log[(3 + i) % 16];
  (u8(f), u16(ms), u16(gap));
}
(u8(0x5c), u32(0));
for (let k = 0; k < 48 * 5; k++) u8(0);

u8(0x5a);
for (let k = 0; k < 8; k++) u16(0);
u8(0x5d);
for (let k = 0; k < 204; k++) u8(0);

const d = Uint8Array.from(out);
assert.equal(d.length, 1002);
const m = A.parseQuick(d);
assert.equal(m.slots[0].learned, true);
assert.deepEqual(m.auto, { stockFields: 5, u1Fields: 7, swaps: 3 });
assert.equal(m.autoLog.total, 3);
assert.deepEqual(
  m.autoLog.fields.map((f) => [
    f.startU1,
    f.stockTrimmed,
    f.swaps,
    f.ms,
    f.gapMs,
    f.starts,
  ]),
  [
    [true, false, 1, 126, 0, [1, 2]],
    [false, true, 0, 127, 160, []],
    [true, false, 0, 125, 161, [2]],
  ],
);
assert.equal(A.presetName(0xd7), "auto + exact bits + fast start");
assert.equal(A.presetNick(4, 0xd7).endsWith(" auto+x+f"), true);
assert.equal(
  A.presetName(0xd6),
  "quick learn + recheck + exact bits + fast start",
);
assert.equal(A.PLANS[3].map((p) => p.toString(16)).join(), "d7,f7,f6");
assert.equal(new Set(A.CHOICES.map(A.presetName)).size, A.CHOICES.length);
assert.equal(
  A.presetName(0xf7),
  "auto, two start points + exact bits + fast start",
);
assert.equal(
  A.presetName(0xf6),
  "quick learn + recheck + exact bits + fast start, no pauses",
);
assert.equal(A.presetNick(4, 0xf7).endsWith(" auto2+x+f"), true);
assert.equal(A.presetNick(4, 0xf6).endsWith(" quick+r+x+f-p"), true);
console.log("auto selftest ok");
