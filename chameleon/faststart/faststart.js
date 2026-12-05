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
//   0x40 quick learn (self-trim only): frequency without phase. The slot learns the reader's frequency in 41 ms (the
//        pulse test's measurement) and plays the card at that trim from then on, with no phase measurement at all.
//        Command 3130 reports what each slot learned.
// Unset slots use the default (self-trim).

import { EXACT_BITS, UNSET, FSK_TYPES, lfName, fmtPpm } from "../common/fsk.js";

export const NO_WATCH = 0x08;
export const FAST_START = 0x10;
export const EMULATE_FIRST = 0x20;
export const QUICK_LEARN = 0x40;
export const CMD_QUICK = 3130;

const MODES = ["stock", "new drive only", "self-trim"];
const SHORT = ["stock", "drive", "selftrim"];

// The choices offered, in this order: self-trim first, then stock, then the drive alone; each with and without
// exact bits, fast start and the watch. Quick learn and emulate first only with self-trim, where they do something
// (quick learn implies emulate first, so it isn't offered with it).
export const CHOICES = [];
for (const mode of [2, 0, 1])
  for (const e of mode === 2 ? [QUICK_LEARN, EMULATE_FIRST, 0] : [0])
    for (const x of [EXACT_BITS, 0])
      for (const f of [FAST_START, 0])
        for (const w of [0, NO_WATCH]) CHOICES.push(mode | e | x | f | w);

export const presetName = (p) =>
  MODES[p & 3] +
  (p & EXACT_BITS ? " + exact bits" : "") +
  (p & QUICK_LEARN ? " + quick learn" : "") +
  (p & EMULATE_FIRST ? " + emulate first" : "") +
  (p & FAST_START ? " + fast start" : "") +
  (p & NO_WATCH ? ", no watch" : "");
// A slot nickname for a preset, e.g. "HID Prox selftrim+x+f" (the CU allows 32 bytes).
export const presetNick = (lfType, p) =>
  `${lfName(lfType)} ${SHORT[p & 3]}${p & EXACT_BITS ? "+x" : ""}${p & QUICK_LEARN ? "+q" : ""}${p & EMULATE_FIRST ? "+e" : ""}${p & FAST_START ? "+f" : ""}${p & NO_WATCH ? "-w" : ""}`;

// Test plans: the modes to compare, in the order they go into slots. Slot 1 is quick learn, slot 2 the door's
// winner (emulate first, mode 9's phase measurement on first contact), both self-trim + exact bits + fast start + the
// watch; slot 3 is slot 1 without fast start, slot 4 plain self-trim.
export const PLANS = {
  4: [
    2 | EXACT_BITS | QUICK_LEARN | FAST_START,
    2 | EXACT_BITS | EMULATE_FIRST | FAST_START,
    2 | EXACT_BITS | QUICK_LEARN,
    2 | EXACT_BITS,
  ],
  6: [
    2 | EXACT_BITS | QUICK_LEARN | FAST_START,
    2 | EXACT_BITS | EMULATE_FIRST | FAST_START,
    2 | EXACT_BITS | QUICK_LEARN,
    2 | EXACT_BITS,
    0,
    EXACT_BITS,
  ],
};

// Command 3130's reply: what each slot learned in 41 ms. ppm: the reader against 125 kHz on the CU's crystal, the
// same as 3120's readerPpm.
export function parseQuick(d) {
  if (d[0] !== 1)
    throw new Error(`3130 reply version ${d[0]}, this page knows version 1`);
  if (d.length !== 2 + 8 * 21)
    throw new Error(`3130 reply is ${d.length} bytes, expected ${2 + 8 * 21}`);
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
  const slots = [];
  for (let i = 0, o = 2; i < 8; i++, o += 21)
    slots.push({
      slot: i,
      preset: d[o],
      learned: d[o + 1] === 1,
      haveLast: d[o + 2] === 1,
      ppm: v.getInt32(o + 3) / 10,
      lastPpm: v.getInt32(o + 7) / 10,
      lastSnr: v.getInt16(o + 11) / 10,
      measures: v.getUint16(o + 13),
      fails: v.getUint16(o + 15),
      lost: v.getUint16(o + 17),
      guesses: v.getUint16(o + 19),
    });
  return { active: d[1], slots };
}

// A quick-learn slot's reader, as text: learned, a guess, or nothing yet.
export function quickText(q) {
  if (!q) return "";
  if (q.learned) return `${fmtPpm(q.ppm)} ppm (41 ms)`;
  if (q.haveLast) return `${fmtPpm(q.lastPpm)} ppm? (one result)`;
  return q.measures || q.fails ? "no line yet" : "";
}

// A crystal-controlled reader sits within about 100 ppm of the CU. Further off, its clock is something else (an LC or
// ceramic oscillator): one real HID reader ran at -4187 ppm. Stock reads such a reader only close in.
export const FAR_PPM = 300;
export const farOff = (ppm) => Math.abs(ppm) > FAR_PPM;

// Plain text for pasting into a chat: one line per slot that matters.
export function report(r, firmware, more) {
  const lines = [`CU firmware ${firmware}, active slot ${r.active + 1}`];
  for (const s of r.slots) {
    if (!FSK_TYPES.has(s.lfType) && !s.kept && !s.fields) continue;
    let l = `slot ${s.slot + 1}: ${lfName(s.lfType)}, ${presetName(s.preset)}${s.stored === UNSET ? " (default)" : ""}, fields seen ${s.fields}`;
    const q = more?.slots[s.slot];
    if (s.preset & QUICK_LEARN) {
      l +=
        q?.learned || q?.haveLast
          ? `, reader ${quickText(q)}`
          : ", no reader learned";
      if (q && (q.measures || q.fails))
        l += `, measured ${q.measures} (${q.fails} no line, ${q.lost} fields gone, ${q.guesses} played on a guess)`;
      if (q?.learned && farOff(q.ppm)) l += ", far off nominal";
    } else if (s.kept)
      l +=
        `, reader ${fmtPpm(s.kept.readerPpm)} ppm vs CU (learned on ${lfName(s.kept.lfType)}, trim ${s.kept.trim})` +
        (farOff(s.kept.readerPpm) ? ", far off nominal" : "");
    else if ((s.preset & 3) === 2) l += ", no reader learned";
    lines.push(l);
  }
  return lines.join("\n");
}
