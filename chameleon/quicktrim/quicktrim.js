// The quick-trim field test: the presets command 3120 sets (../common/fsk.js) and the report. No DOM, no Web Serial
// in here.
//
// The test firmware (fork branch test/paradox-quicktrim) gives each slot a preset, saved on the CU. The preset is a
// mode, 0 stock (LF_MOD, no trim), 1 drive (U1, no trim) or 2 quick learn (U1 at a trim learned from the reader's
// carrier), and four flags:
//   0x04 exact bits: HID Prox and Paradox bits at exactly 50 carrier cycles on average.
//   0x08 no watch: bursts with a field check after each, instead of the field watch's play without a break. U1
//        always plays bursts, so the flag changes only stock.
//   0x10 fast start: the field's first frame ~2.1 ms after the field comes on, as a T5577's.
//   0x80 recheck (quick learn only): one 20 ms measurement at a field's start, so another reader is relearned at once.
//        A field that starts within 2 s of the slot's last short field skips it.
// The firmware also accepts 0x20 and 0x40 with quick learn (the research builds' emulate first and quick learn),
// which change nothing there. Its HID Prox and Paradox default, 0xd6, carries 0x40. A slot with no preset set plays
// its type's default: 0xd6 for HID Prox and Paradox, stock for ioProx.

import { EXACT_BITS, UNSET, FSK_TYPES, lfName, fmtPpm } from "../common/fsk.js";
import * as FS from "../faststart/faststart.js";
export { fieldText } from "../faststart/faststart.js";
import { fieldText } from "../faststart/faststart.js";

export const NO_WATCH = 0x08;
export const FAST_START = 0x10;
export const QUICK_LEARN = 0x40;
export const RECHECK = 0x80;
export const CMD_QUICK = 3130;

const QUICK = 2 | QUICK_LEARN; // mode 2 as the firmware's default writes it
export const DEFAULT = QUICK | EXACT_BITS | FAST_START | RECHECK; // 0xd6

export const isQuick = (p) => (p & 3) === 2;

const MODES = ["stock", "drive, no trim", "quick learn"];
const SHORT = ["stock", "drive", "quick"];

// The choices offered, in this order: quick learn first, then stock, then the drive alone, each with and without
// exact bits and fast start. The recheck only with quick learn, no watch only with stock.
export const CHOICES = [];
for (const mode of [QUICK, 0, 1])
  for (const r of mode === QUICK ? [RECHECK, 0] : [0])
    for (const x of [EXACT_BITS, 0])
      for (const f of [FAST_START, 0])
        for (const w of mode === 0 ? [0, NO_WATCH] : [0])
          CHOICES.push(mode | r | x | f | w);

export const presetName = (p) =>
  MODES[p & 3] +
  (isQuick(p) && p & RECHECK ? " + recheck" : "") +
  (p & EXACT_BITS ? " + exact bits" : "") +
  (p & FAST_START ? " + fast start" : "") +
  (p & NO_WATCH ? ", no watch" : "");
// A slot nickname for a preset, e.g. "Paradox quick+r+x+f" (the CU allows 32 bytes).
export const presetNick = (lfType, p) =>
  `${lfName(lfType)} ${SHORT[p & 3]}${isQuick(p) && p & RECHECK ? "+r" : ""}${p & EXACT_BITS ? "+x" : ""}${p & FAST_START ? "+f" : ""}${p & NO_WATCH ? "-w" : ""}`;

// Test plans: the modes to compare, in the order they go into slots. Slot 1 the default. Slot 2 the same drive with
// no trim, to show whether the trim matters. Slot 3 LF_MOD with the same timing, to show whether the drive matters.
// The 4-slot plan adds stock.
export const PLANS = {
  3: [DEFAULT, 1 | EXACT_BITS | FAST_START, EXACT_BITS | FAST_START],
  4: [DEFAULT, 1 | EXACT_BITS | FAST_START, EXACT_BITS | FAST_START, 0],
};

// Command 3130's reply, as the fast start page reads it. This build's version 2 reply adds a U1 test record after the
// last field record, tagged 0x51, which the page doesn't show.
const QUICK_LEN = 2 + 8 * 27 + 4 + 8 * 20;
export function parseQuick(d) {
  if (d[0] === 2 && d.length > QUICK_LEN && d[QUICK_LEN] === 0x51)
    d = d.subarray(0, QUICK_LEN);
  return FS.parseQuick(d);
}

// A quick-learn slot's reader, as text: learned, one result, or nothing yet.
export function quickText(q) {
  if (!q) return "";
  if (q.learned) return `${fmtPpm(q.ppm)} ppm`;
  if (q.haveLast) return `${fmtPpm(q.lastPpm)} ppm? (one result)`;
  return q.measures || q.fails ? "no line yet" : "";
}

// A crystal-controlled reader sits within about 100 ppm of the CU. Further off, its clock is something else (an LC or
// ceramic oscillator).
export const FAR_PPM = 300;
export const farOff = (ppm) => Math.abs(ppm) > FAR_PPM;

// Plain text for pasting into a chat: one line per slot that matters, then the last fields.
export function report(r, firmware, more) {
  const lines = [`CU firmware ${firmware}, active slot ${r.active + 1}`];
  for (const s of r.slots) {
    if (!FSK_TYPES.has(s.lfType) && !s.fields) continue;
    let l = `slot ${s.slot + 1}: ${lfName(s.lfType)}, ${presetName(s.preset)}${s.stored === UNSET ? " (default)" : ""}, fields seen ${s.fields}`;
    const q = more?.slots[s.slot];
    if (isQuick(s.preset)) {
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
  if (more?.fields?.length) {
    lines.push(
      `last ${more.fields.length} of ${more.total} fields, oldest first:`,
    );
    for (const f of more.fields) lines.push("  " + fieldText(f));
  }
  return lines.join("\n");
}
