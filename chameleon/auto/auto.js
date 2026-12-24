// The auto field test: the quick-trim presets (../quicktrim/quicktrim.js) plus mode 3, auto, and auto's record of
// its last fields. No DOM, no Web Serial in here.
//
// The test firmware (fork branch exp/printer-u1-test, on exp/phase-learn) adds mode 3 to the quick-trim modes. An auto slot learns the
// reader's frequency from a 5 ms look before its first frame at a new reader, and checks it with short looks while it
// plays. Until it has learned one, it plays only stock. Its fields take turns between two drives: U1 at the learned
// trim, and stock (LF_MOD). Each field starts on the drive the field before didn't start on. A field that stays on
// swaps drive after 4, 4, 8 and 8 frames, then every 16. A stock turn plays at the learned trim once the field's
// looks have confirmed or learned the reader. The firmware writes auto as 0xd7, with the quick learn and
// recheck flags set. A slot with no preset set plays its type's default: 0xd7 for HID Prox, stock for ioProx.
//
// On the drive this build plays four frames between field checks. The build before played two. Flag 0x20 picks one of
// two other ways to play the drive, for a printer reader that hasn't read it: with auto, each turn on the drive
// starts at the other of two points in the reader's carrier cycle, and with quick learn the drive plays without a
// pause and checks the field every 2 s.

import { EXACT_BITS, UNSET, FSK_TYPES, lfName } from "../common/fsk.js";
import * as Q from "../quicktrim/quicktrim.js";
export {
  fieldText,
  quickText,
  farOff,
  CMD_QUICK,
} from "../quicktrim/quicktrim.js";
import { fieldText, quickText, farOff } from "../quicktrim/quicktrim.js";

export const AUTO = 3;
export const DEFAULT =
  AUTO | Q.QUICK_LEARN | Q.RECHECK | EXACT_BITS | Q.FAST_START; // 0xd7
export const TEST_PLAY = 0x20;
export const AUTO_TWO_STARTS = DEFAULT | TEST_PLAY; // 0xf7
export const NO_PAUSE = Q.DEFAULT | TEST_PLAY; // 0xf6

export const isAuto = (p) => (p & 3) === AUTO;
const isNoPause = (p) => Q.isQuick(p) && (p & TEST_PLAY) !== 0;
// Auto and quick learn both learn the reader.
export const learns = (p) => (p & 3) >= 2;

// The choices offered: auto first, then the two other ways to play the drive, then the quick-trim page's.
export const CHOICES = [DEFAULT, AUTO_TWO_STARTS, NO_PAUSE, ...Q.CHOICES];

export const presetName = (p) =>
  isAuto(p)
    ? "auto" +
      (p & TEST_PLAY ? ", two start points" : "") +
      (p & EXACT_BITS ? " + exact bits" : "") +
      (p & Q.FAST_START ? " + fast start" : "")
    : Q.presetName(p) + (isNoPause(p) ? ", no pauses" : "");
// A slot nickname for a preset, e.g. "HID Prox auto+x+f" (the CU allows 32 bytes).
export const presetNick = (lfType, p) =>
  isAuto(p)
    ? `${lfName(lfType)} auto${p & TEST_PLAY ? "2" : ""}${p & EXACT_BITS ? "+x" : ""}${p & Q.FAST_START ? "+f" : ""}`
    : Q.presetNick(lfType, p) + (isNoPause(p) ? "-p" : "");

// Test plans, in the order the modes go into slots. Slot 1 auto, the default. Slot 2 auto with two start points.
// Slot 3 quick learn with the drive unbroken. The 4-slot plan adds plain stock.
export const PLANS = {
  3: [DEFAULT, AUTO_TWO_STARTS, NO_PAUSE],
  4: [DEFAULT, AUTO_TWO_STARTS, NO_PAUSE, 0],
};

// Command 3130's reply: the quick-trim layout, then test records, each a tag byte and a fixed length. The page reads
// 0x57 (auto's counts) and 0x5B (auto's last 16 fields) and skips the rest.
const QUICK_LEN = 2 + 8 * 27 + 4 + 8 * 20;
const TAIL_LEN = {
  0x51: 15,
  0x52: 24,
  0x53: 9,
  0x56: 3,
  0x57: 9,
  0x58: 5,
  0x59: 3,
  0x5a: 17,
  0x5b: 85,
  0x5c: 245,
  0x5d: 205,
};
const AUTO_LOG_N = 16;

export function parseQuick(d) {
  const more = Q.parseQuick(d.subarray(0, Math.min(d.length, QUICK_LEN)));
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
  for (let o = QUICK_LEN; o < d.length;) {
    const len = TAIL_LEN[d[o]];
    if (!len || o + len > d.length) break;
    if (d[o] === 0x57)
      more.auto = {
        stockFields: v.getUint16(o + 3),
        u1Fields: v.getUint16(o + 5),
        swaps: v.getUint16(o + 7),
      };
    if (d[o] === 0x5b) {
      const total = v.getUint32(o + 1);
      const fields = [];
      for (let i = 0; i < AUTO_LOG_N; i++) {
        const e = o + 5 + 5 * i;
        fields.push({
          startU1: (d[e] & 1) !== 0,
          stockTrimmed: (d[e] & 2) !== 0,
          // The start points its turns on the drive used: 1, 2 or both. Firmware before this build leaves it empty.
          starts: [1, 2].filter((k) => d[e] & (2 << k)),
          swaps: d[e] >> 4,
          ms: v.getUint16(e + 1),
          gapMs: v.getUint16(e + 3),
        });
      }
      // Oldest first. Until 16 fields have ended, the first entries are empty.
      more.autoLog = {
        total,
        fields: fields.slice(AUTO_LOG_N - Math.min(total, AUTO_LOG_N)),
      };
    }
    o += len;
  }
  return more;
}

// One of auto's fields, as text.
export const autoFieldText = (f) =>
  `${(f.ms / 1000).toFixed(2)} s, started on ${f.startU1 ? "the drive" : "stock"}, ${f.swaps} swap${f.swaps === 1 ? "" : "s"}${f.stockTrimmed ? ", stock trimmed" : ""}${f.starts.length ? `, start point ${f.starts.join(" and ")}` : ""}, ${(f.gapMs / 1000).toFixed(2)} s after the field before`;

// Plain text for pasting into a chat: one line per slot that matters, then the last fields.
// name(p) names a mode, for a page with its own names.
export function report(r, firmware, more, name = presetName) {
  const lines = [`CU firmware ${firmware}, active slot ${r.active + 1}`];
  for (const s of r.slots) {
    if (!FSK_TYPES.has(s.lfType) && !s.fields) continue;
    let l = `slot ${s.slot + 1}: ${lfName(s.lfType)}, ${name(s.preset)}${s.stored === UNSET ? " (default)" : ""}, fields seen ${s.fields}`;
    const q = more?.slots[s.slot];
    if (learns(s.preset)) {
      l +=
        q?.learned || q?.haveLast
          ? `, reader ${quickText(q)}`
          : ", no reader learned";
      if (q && (q.measures || q.fails))
        l += `, measured ${q.measures} (${q.fails} no line, ${q.lost} fields gone, ${q.guesses} played on a guess)`;
      if (q && (q.reSame || q.reNew || q.reNoLine))
        l += `, rechecks: ${q.reSame} same reader, ${q.reNew} another reader, ${q.reNoLine} no line`;
      if (q?.learned && farOff(q.ppm)) l += ", far off nominal";
    }
    lines.push(l);
  }
  if (more?.auto)
    lines.push(
      `auto: ${more.auto.u1Fields} fields started on the drive, ${more.auto.stockFields} on stock, ${more.auto.swaps} swaps`,
    );
  if (more?.autoLog?.fields.length) {
    lines.push(
      `auto's last ${more.autoLog.fields.length} of ${more.autoLog.total} fields, oldest first:`,
    );
    for (const f of more.autoLog.fields) lines.push("  " + autoFieldText(f));
  }
  if (more?.fields?.length) {
    lines.push(
      `last ${more.fields.length} of ${more.total} fields, oldest first:`,
    );
    for (const f of more.fields) lines.push("  " + fieldText(f));
  }
  return lines.join("\n");
}
