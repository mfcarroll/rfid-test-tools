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
//   0x80 recheck (with quick learn only): a slot that has learned a reader measures once at every field's start, and
//        relearns at once if the reader differs by more than 50 ppm, instead of after a 2 s hold.
// Unset slots use the default (self-trim).

import { EXACT_BITS, UNSET, FSK_TYPES, lfName, fmtPpm } from "../common/fsk.js";

export const NO_WATCH = 0x08;
export const FAST_START = 0x10;
export const EMULATE_FIRST = 0x20;
export const QUICK_LEARN = 0x40;
export const RECHECK = 0x80;
export const CMD_QUICK = 3130;

const MODES = ["stock", "new drive only", "self-trim"];
const SHORT = ["stock", "drive", "selftrim"];

// The choices offered, in this order: self-trim first, then stock, then the drive alone; each with and without
// exact bits, fast start and the watch. Quick learn and emulate first only with self-trim, where they do something
// (quick learn implies emulate first, so it isn't offered with it).
export const CHOICES = [];
for (const mode of [2, 0, 1])
  for (const e of mode === 2
    ? [QUICK_LEARN | RECHECK, QUICK_LEARN, EMULATE_FIRST, 0]
    : [0])
    for (const x of [EXACT_BITS, 0])
      for (const f of [FAST_START, 0])
        for (const w of [0, NO_WATCH]) CHOICES.push(mode | e | x | f | w);

export const presetName = (p) =>
  MODES[p & 3] +
  (p & EXACT_BITS ? " + exact bits" : "") +
  (p & QUICK_LEARN ? " + quick learn" : "") +
  (p & RECHECK ? " + recheck" : "") +
  (p & EMULATE_FIRST ? " + emulate first" : "") +
  (p & FAST_START ? " + fast start" : "") +
  (p & NO_WATCH ? ", no watch" : "");
// A slot nickname for a preset, e.g. "HID Prox selftrim+x+f" (the CU allows 32 bytes).
export const presetNick = (lfType, p) =>
  `${lfName(lfType)} ${SHORT[p & 3]}${p & EXACT_BITS ? "+x" : ""}${p & QUICK_LEARN ? "+q" : ""}${p & RECHECK ? "r" : ""}${p & EMULATE_FIRST ? "+e" : ""}${p & FAST_START ? "+f" : ""}${p & NO_WATCH ? "-w" : ""}`;

// Test plans: the modes to compare, in the order they go into slots, all self-trim + exact bits + fast start + the
// watch. Slot 1 quick learn with the recheck, slot 2 quick learn without it (relearns only after a 2 s hold), slot 3
// emulate first (the first door's winner, mode 9's phase measurement on first contact), slot 4 plain self-trim.
export const PLANS = {
  4: [
    2 | EXACT_BITS | QUICK_LEARN | RECHECK | FAST_START,
    2 | EXACT_BITS | QUICK_LEARN | FAST_START,
    2 | EXACT_BITS | EMULATE_FIRST | FAST_START,
    2 | EXACT_BITS,
  ],
  6: [
    2 | EXACT_BITS | QUICK_LEARN | RECHECK | FAST_START,
    2 | EXACT_BITS | QUICK_LEARN | FAST_START,
    2 | EXACT_BITS | EMULATE_FIRST | FAST_START,
    2 | EXACT_BITS,
    0,
    EXACT_BITS,
  ],
};

// Command 3130's reply: what each slot learned in 41 ms, and (version 2) the rechecks and the last 8 fields. ppm: the
// reader against 125 kHz on the CU's crystal, the same as 3120's readerPpm.
const FL_END = [
  "burst check",
  "watch: no field",
  "watch: not sure",
  "watch: 5 s backstop",
  "2 s check",
  "went while measured",
  "2 s check", // the auto page's firmware, on a drive with no pauses
];
export function parseQuick(d) {
  const ver = d[0];
  if (ver !== 1 && ver !== 2)
    throw new Error(
      `3130 reply version ${ver}, this page knows versions 1 and 2`,
    );
  const per = ver === 2 ? 27 : 21;
  const want = 2 + 8 * per + (ver === 2 ? 4 + 8 * 20 : 0);
  if (d.length !== want)
    throw new Error(`3130 reply is ${d.length} bytes, expected ${want}`);
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
  const slots = [];
  for (let i = 0, o = 2; i < 8; i++, o += per)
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
      reSame: ver === 2 ? v.getUint16(o + 21) : 0,
      reNew: ver === 2 ? v.getUint16(o + 23) : 0,
      reNoLine: ver === 2 ? v.getUint16(o + 25) : 0,
    });
  const fields = [];
  let total = 0;
  if (ver === 2) {
    let o = 2 + 8 * per;
    total = v.getUint32(o);
    o += 4;
    for (let k = 0; k < 8; k++, o += 20) {
      if (k >= total) continue;
      const fl = d[o + 1];
      fields.push({
        slot: d[o],
        trimOnly: !!(fl & 0x01),
        quick: !!(fl & 0x02),
        measured: !!(fl & 0x04),
        recheck: !!(fl & 0x08),
        learned: !!(fl & 0x10),
        newReader: !!(fl & 0x20),
        guess: !!(fl & 0x40),
        recheckSame: !!(fl & 0x80),
        ppm: v.getInt32(o + 2) / 10,
        ms: v.getUint16(o + 6),
        windows: v.getUint16(o + 8),
        sure: v.getUint16(o + 10),
        empty: v.getUint16(o + 12),
        lo: v.getUint16(o + 14),
        hi: v.getUint16(o + 16),
        end: FL_END[d[o + 18] & 0x3f] ?? `end ${d[o + 18] & 0x3f}`,
        pulseSkip: !!(d[o + 18] & 0x40), // feat/lf-fsk-quicktrim: skipped the recheck, as a pulsed reader's
        results: d[o + 19],
      });
    }
  }
  return { active: d[1], slots, fields, total };
}

// One field record as text: what quick learn did, how long the field lasted, what the watch saw and what ended it.
export function fieldText(f) {
  const q = [];
  if (f.pulseSkip) q.push("recheck skipped (pulsed reader)");
  if (f.recheckSame) q.push("recheck: same reader");
  if (f.newReader) q.push("recheck: another reader");
  if (f.learned) q.push("learned");
  if (f.guess) q.push("played on a guess");
  if (f.measured && !q.length)
    q.push(f.results ? "measured" : "measured, no line");
  if (f.results) q.push(`${fmtPpm(f.ppm)} ppm`);
  const w = f.windows
    ? `, watch ${f.windows} windows (${f.sure} sure, ${f.empty} empty, max ${f.lo}–${f.hi})`
    : "";
  return `slot ${f.slot + 1}, ${(f.ms / 1000).toFixed(2)} s${q.length ? ", " + q.join(", ") : ""}${w}, ended by ${f.end}`;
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
      if (q && (q.reSame || q.reNew || q.reNoLine))
        l += `, rechecks: ${q.reSame} same reader, ${q.reNew} another reader, ${q.reNoLine} no line`;
      if (q?.learned && farOff(q.ppm)) l += ", far off nominal";
    } else if (s.kept)
      l +=
        `, reader ${fmtPpm(s.kept.readerPpm)} ppm vs CU (learned on ${lfName(s.kept.lfType)}, trim ${s.kept.trim})` +
        (farOff(s.kept.readerPpm) ? ", far off nominal" : "");
    else if ((s.preset & 3) === 2) l += ", no reader learned";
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
