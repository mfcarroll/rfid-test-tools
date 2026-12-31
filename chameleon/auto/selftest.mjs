// node selftest.mjs: checks auto.js's 3130 parser on a made-up reply in the test firmware's layout (exp/printer-u1-test
// 8c6c0c45, lf_tag_em_quick_status()): version 2, the quick-trim part, then the test records 0x51 to 0x5D.
import assert from "node:assert/strict";
import * as A from "./auto.js";
import * as X from "./turns.js";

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

// turns.js, this page's own module. auto.js above is the fsk2a-loop page's since 2026-12-26. The 5070 replies follow
// lf_emu_visit_t in the test firmware (exp/lf-thin-fsk-printer-test-3, lf_emu_log.h).
{
  const u16 = (x) => [(x >> 8) & 0xff, x & 0xff];
  const visit = (o) => [
    ...u16(o.gap),
    ...u16(o.ms),
    o.mode,
    o.flags,
    ...u16(o.knew ?? 0),
    ...[o.fields, o.stock, o.drive, o.looks, o.refused, 0],
    ...u16(o.longest ?? 0),
    ...u16(o.driveMs ?? 0),
    ...u16(o.drivePpm ?? 0),
    ...u16(o.look ?? 0),
    ...u16(o.ripple ?? 0),
  ];
  const reply = (total, ...visits) =>
    Uint8Array.from([1, ...u16(total), ...visits.flat()]);

  assert.deepEqual(X.parseVisits(reply(0)), { total: 0, visits: [] });
  const printer = {
    ...{ gap: 0xffff, ms: 9950, mode: 4, flags: 0x80, fields: 8, stock: 8 },
    ...{ drive: 4, looks: 5, refused: 1, longest: 1900, driveMs: 7600 },
    ...{ drivePpm: 2070, look: 2071, ripple: 700 },
  };
  const missed = {
    ...{ gap: 52, ms: 10100, mode: 4, flags: 1, knew: -12, fields: 30 },
    ...{ stock: 30, drive: 0, looks: 0, refused: 0 },
  };
  const parsed = X.parseVisits(reply(14, visit(printer), visit(missed)));
  assert.equal(parsed.total, 14);
  assert.equal(
    X.visitText(parsed.visits[0]),
    "after sleep, lasted 9.9 s, drove the antenna 4×, 7.6 s in all, longest 1.9 s, at +2070 ppm, stock 8×, reader +2071 ppm, signal 700, 5 measurements, 1 refused, knew no reader, auto, growing turns",
  );
  assert.equal(
    X.visitText(parsed.visits[1]),
    "5.2 s after the one before, lasted 10.1 s, never drove the antenna, stock 30×, didn't measure the reader, 0 measurements, 0 refused, knew a reader at -12 ppm, auto",
  );
  assert.throws(() => X.parseVisits(Uint8Array.of(2, 0, 0)), /version 2/);
  assert.throws(() => X.parseVisits(Uint8Array.of(1, 0, 1, 5)), /4 bytes/);

  const options = X.parseOptions(Uint8Array.of(4, 0x81, 0xff, 0xee));
  assert.deepEqual(options, { preset: X.AUTO_GROWING, learned: -18 });
  assert.equal(X.parseOptions(Uint8Array.of(3, 0, 0, 5)).learned, null);
  assert.deepEqual([...X.reqOptions(1, X.AUTO_GROWING)], [1, 4, 0x80, 0, 0]);
  assert.deepEqual([...X.reqOptions(0, X.DRIVE)], [0, 3, 0, 0, 0]);
  assert.deepEqual(
    [...X.reqOptions(3, X.DRIVE_LOAD_TRACK)],
    [3, 3, 0x60, 0, 0],
  );
  assert.deepEqual([...X.reqOptions(4, X.AUTO_LOAD_TRACK)], [4, 4, 0x60, 0, 0]);
  assert.equal(
    X.parseOptions(Uint8Array.of(3, 0x61, 0, 9)).preset,
    X.DRIVE_LOAD_TRACK,
  );
  assert.equal(
    X.presetName(X.DRIVE_LOAD_TRACK),
    "drive, with load, follows the phase",
  );
  assert.equal(
    X.presetNick(200, X.AUTO_LOAD_TRACK),
    "HID Prox auto load track",
  );
  assert.deepEqual(X.PLANS[5].map(X.presetName), [
    "drive",
    "auto, growing turns",
    "auto, with load",
    "drive, with load, follows the phase",
    "auto, with load, follows the phase",
  ]);
  assert.equal(new Set(X.CHOICES.map(X.presetName)).size, X.CHOICES.length);
  for (const p of X.CHOICES)
    assert.ok(new TextEncoder().encode(X.presetNick(200, p)).length <= 32);

  const text = X.report(
    {
      active: 1,
      slots: [0, 1, 2].map((slot) => ({
        slot,
        lfType: slot === 2 ? 100 : 200,
        preset: X.AUTO,
        learned: slot ? 2070 : null,
        ...(slot === 1 ? parsed : { total: 0, visits: [] }),
      })),
    },
    "v1",
  );
  assert.match(
    text,
    /^CU firmware v1, active slot 2\nslot 1: HID Prox, auto, no reader learned, tries recorded: 0\nslot 2:/,
  );
  assert.match(text, /\n  13\. after sleep.*\n  14\. 5\.2 s after/);
  assert.ok(!text.includes("slot 3"));
}
console.log("auto selftest ok");
