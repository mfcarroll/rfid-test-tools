// The self-trim + field watch + fast start field test: the presets command 3120 sets (../common/fsk.js) and the
// report. No DOM, no Web Serial in here.
//
// The test firmware (fork branch test/fsk-selftrim-watch-faststart) gives each slot a preset, saved on the CU. The
// preset is a mode, 0 stock, 1 drive (the new modulation drive, no trim) or 2 self-trim, and three flags:
//   0x04 exact bits: HID Prox and Paradox bits at exactly 50 carrier cycles on average.
//   0x08 no watch: bursts with a field check after each, as stock firmware does, instead of the field watch's play
//        without a break.
//   0x10 fast start: the field's first frame ~2.1 ms after the field comes on, as a T5577's, and the burst watchdog
//        held off while self-trim measures.
//   0x20 emulate first (self-trim only): a slot that remembers the reader plays the card at its kept trim from the
//        field's start, with no phase measurement in that field. First contact still measures.
// Unset slots use the default (self-trim).

import { EXACT_BITS, UNSET, FSK_TYPES, lfName, fmtPpm } from "../common/fsk.js";

export const NO_WATCH = 0x08;
export const FAST_START = 0x10;
export const EMULATE_FIRST = 0x20;

const MODES = ["stock", "new drive only", "self-trim"];
const SHORT = ["stock", "drive", "selftrim"];

// The choices offered, in this order: self-trim first, then stock, then the drive alone; each with and without
// exact bits, fast start and the watch. Emulate first only with self-trim, where it does something.
export const CHOICES = [];
for (const mode of [2, 0, 1])
  for (const e of mode === 2 ? [EMULATE_FIRST, 0] : [0])
    for (const x of [EXACT_BITS, 0])
      for (const f of [FAST_START, 0])
        for (const w of [0, NO_WATCH]) CHOICES.push(mode | e | x | f | w);

export const presetName = (p) =>
  MODES[p & 3] +
  (p & EXACT_BITS ? " + exact bits" : "") +
  (p & EMULATE_FIRST ? " + emulate first" : "") +
  (p & FAST_START ? " + fast start" : "") +
  (p & NO_WATCH ? ", no watch" : "");
// A slot nickname for a preset, e.g. "HID Prox selftrim+x+f" (the CU allows 32 bytes).
export const presetNick = (lfType, p) =>
  `${lfName(lfType)} ${SHORT[p & 3]}${p & EXACT_BITS ? "+x" : ""}${p & EMULATE_FIRST ? "+e" : ""}${p & FAST_START ? "+f" : ""}${p & NO_WATCH ? "-w" : ""}`;

// Test plans: the modes to compare, in the order they go into slots. Slots 1 and 2 are the A/B for emulate first
// (both self-trim + exact bits + the watch); slot 3 adds fast start to slot 1, slot 4 is fast start alone.
export const PLANS = {
  4: [
    2 | EXACT_BITS | EMULATE_FIRST,
    2 | EXACT_BITS,
    2 | EXACT_BITS | EMULATE_FIRST | FAST_START,
    2 | EXACT_BITS | FAST_START,
  ],
  6: [
    2 | EXACT_BITS | EMULATE_FIRST,
    2 | EXACT_BITS,
    2 | EXACT_BITS | EMULATE_FIRST | FAST_START,
    2 | EXACT_BITS | FAST_START,
    0,
    EXACT_BITS,
  ],
};

// A crystal-controlled reader sits within about 100 ppm of the CU. Further off, its clock is something else (an LC or
// ceramic oscillator): one real HID reader ran at -4187 ppm. Stock reads such a reader only close in.
export const FAR_PPM = 300;
export const farOff = (ppm) => Math.abs(ppm) > FAR_PPM;

// Plain text for pasting into a chat: one line per slot that matters.
export function report(r, firmware) {
  const lines = [`CU firmware ${firmware}, active slot ${r.active + 1}`];
  for (const s of r.slots) {
    if (!FSK_TYPES.has(s.lfType) && !s.kept && !s.fields) continue;
    let l = `slot ${s.slot + 1}: ${lfName(s.lfType)}, ${presetName(s.preset)}${s.stored === UNSET ? " (default)" : ""}, fields seen ${s.fields}`;
    if (s.kept)
      l +=
        `, reader ${fmtPpm(s.kept.readerPpm)} ppm vs CU (learned on ${lfName(s.kept.lfType)}, trim ${s.kept.trim})` +
        (farOff(s.kept.readerPpm) ? ", far off nominal" : "");
    else if ((s.preset & 3) === 2) l += ", no reader learned";
    lines.push(l);
  }
  return lines.join("\n");
}
