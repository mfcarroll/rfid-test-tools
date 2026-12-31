// The auto test: each slot's options (command 5062) and the record of its visits to a reader (command 5070, only in
// this page's test firmware, fork branch exp/lf-thin-fsk-printer-test-3). No DOM, no Web Serial in here.
//
// The page's shared code (../common/fsk-page.js) keeps a slot's mode in one number, its preset. Here that is the
// slot's mode and flags, with a mark that keeps it apart from the presets of the older test firmwares.

import { STATUS_SUCCESS, STATUS_INVALID_CMD } from "../common/cu.js";
import { CMD, FSK_TYPES, lfName } from "../common/fsk.js";
import { CMD_GET_SLOT_INFO, parseSlotInfo } from "../common/slots.js";

export const CMD_OPTIONS = 5062;
export const CMD_VISITS = 5070;
const CLEAR = 0xc1;

export const LEARNED = 0x01; // the slot has learned a reader
const LATE_START = 0x02;
const EARLY_START = 0x04;
export const GROWING = 0x80; // auto's turns grow on from pulse to pulse
export const LOAD = 0x40; // while the card drives the antenna, it also switches the load as stock does
export const TRACK = 0x20; // with the load: the drive also follows the reader's phase

const MARK = 0x10000;
/** @param {number} mode @param {number} [flags] */
const preset = (mode, flags = 0) => MARK | (mode << 8) | (flags & ~LEARNED);
export const isPreset = (p) => p >= MARK;
const modeOf = (p) => (p >> 8) & 0xff;
const flagsOf = (p) => p & 0xff;

export const DEFAULT = preset(0);
export const STOCK = preset(1);
export const TRIM = preset(2);
export const DRIVE = preset(3);
export const AUTO = preset(4);
export const AUTO_GROWING = preset(4, GROWING);
export const AUTO_GROWING_LOAD = preset(4, GROWING | LOAD);
export const AUTO_LOAD = preset(4, LOAD);
export const DRIVE_LOAD = preset(3, LOAD);
export const DRIVE_LOAD_TRACK = preset(3, LOAD | TRACK);
export const AUTO_LOAD_TRACK = preset(4, LOAD | TRACK);

export const CHOICES = [
  DRIVE,
  AUTO_GROWING,
  AUTO_LOAD,
  DRIVE_LOAD_TRACK,
  AUTO_LOAD_TRACK,
  AUTO_GROWING_LOAD,
  AUTO,
  DRIVE_LOAD,
  STOCK,
  TRIM,
  DEFAULT,
];
const MODES = ["the card type's default", "stock", "trim", "drive", "auto"];

export const presetName = (p) =>
  (MODES[modeOf(p)] ?? `mode ${modeOf(p)}`) +
  (flagsOf(p) & GROWING ? ", growing turns" : "") +
  (flagsOf(p) & LOAD ? ", with load" : "") +
  (flagsOf(p) & TRACK ? ", follows the phase" : "") +
  (flagsOf(p) & LATE_START ? ", late start" : "") +
  (flagsOf(p) & EARLY_START ? ", early start" : "");
// A slot nickname for a preset (the CU allows 32 bytes)
export const presetNick = (lfType, p) =>
  `${lfName(lfType)} ${modeOf(p) ? MODES[modeOf(p)] : "default"}${flagsOf(p) & GROWING ? " growing" : ""}${flagsOf(p) & LOAD ? " load" : ""}${flagsOf(p) & TRACK ? " track" : ""}`;

// The modes to compare, in slots 1 to n
export const PLANS = {
  5: [DRIVE, AUTO_GROWING, AUTO_LOAD, DRIVE_LOAD_TRACK, AUTO_LOAD_TRACK],
  3: [DRIVE, AUTO_GROWING, AUTO_LOAD],
};

// ---------------------------------------------------------------- the CU's replies

// 5062: mode, flags, learned ppm
export function parseOptions(d) {
  if (d.length !== 4)
    throw new Error(`5062 answered ${d.length} bytes, expected 4`);
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
  return {
    preset: preset(d[0], d[1]),
    learned: d[1] & LEARNED ? v.getInt16(2) : null,
  };
}
export const reqOptions = (slot, p) =>
  Uint8Array.of(slot, modeOf(p), flagsOf(p), 0, 0); // forgets what the slot learned

// 5070: version, the number of visits ever, then the last 12 at most, oldest first. A visit is one try at a reader: all
// its fields with less than a second between them.
const VISIT_LEN = 24;
export function parseVisits(d) {
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
  if (d[0] !== 1)
    throw new Error(`5070 reply version ${d[0]}, this page knows version 1`);
  if ((d.length - 3) % VISIT_LEN)
    throw new Error(`5070 answered ${d.length} bytes`);
  const visits = [];
  for (let o = 3; o < d.length; o += VISIT_LEN) {
    const gap = v.getUint16(o);
    const looks = d[o + 11],
      refused = d[o + 12];
    visits.push({
      gapS: gap === 0xffff ? null : gap / 10, // null: the CU slept or restarted since
      ms: v.getUint16(o + 2),
      mode: presetName(preset(d[o + 4], d[o + 5])),
      knew: d[o + 5] & LEARNED ? v.getInt16(o + 6) : null, // the reader it had learned before
      fields: d[o + 8],
      stockTurns: d[o + 9],
      driveTurns: d[o + 10],
      looks,
      refused,
      longestDriveMs: v.getUint16(o + 14),
      driveMs: v.getUint16(o + 16),
      drivePpm: d[o + 10] ? v.getInt16(o + 18) : null,
      reader: looks > refused ? v.getInt16(o + 20) : null, // the last measurement
      ripple: v.getUint16(o + 22),
    });
  }
  return { total: v.getUint16(1), visits };
}

// ---------------------------------------------------------------- the CU, for ../common/fsk-page.js

async function ask(cu, cmd, req, what) {
  const r = await cu.cmd(cmd, req);
  if (r.status === STATUS_INVALID_CMD)
    throw Object.assign(new Error(`this firmware has no ${what}`), {
      noSupport: true,
    });
  if (r.status !== STATUS_SUCCESS)
    throw new Error(`${cmd} returned status 0x${r.status.toString(16)}`);
  return r.data;
}

export const device = {
  // What a slot restored from another page's backup plays
  unset: DEFAULT,
  // Every slot's card type, mode and visits
  async read(cu) {
    const slots = [];
    const types = parseSlotInfo((await cu.ok(CMD_GET_SLOT_INFO)).data);
    for (let slot = 0; slot < 8; slot++) {
      const o = parseOptions(
        await ask(cu, CMD_OPTIONS, Uint8Array.of(slot), "slot options"),
      );
      const v = parseVisits(
        await ask(cu, CMD_VISITS, Uint8Array.of(slot), "record of visits"),
      );
      slots.push({
        slot,
        lfType: types[slot].lf,
        stored: o.preset,
        ...o,
        ...v,
        fields: v.total,
      });
    }
    return { active: (await cu.ok(CMD.GET_ACTIVE_SLOT)).data[0], slots };
  },
  // Clears every slot's visits and the reader it learned, and saves that
  async clear(cu) {
    await ask(cu, CMD_VISITS, Uint8Array.of(CLEAR), "record of visits");
    const { slots } = await device.read(cu);
    for (const s of slots)
      if (s.learned !== null)
        await cu.ok(CMD_OPTIONS, reqOptions(s.slot, s.preset));
    await cu.ok(CMD.SLOT_DATA_CONFIG_SAVE);
    return await device.read(cu);
  },
};

// ---------------------------------------------------------------- the report

const ppmText = (ppm) => `${ppm > 0 ? "+" : ""}${ppm} ppm`;
const s1 = (ms) => `${(ms / 1000).toFixed(1)} s`;

/** @param {ReturnType<typeof parseVisits>["visits"][number]} v */
export const visitText = (v) =>
  [
    v.gapS === null
      ? "after sleep"
      : v.gapS >= 6000
        ? "over 10 min after the one before"
        : `${v.gapS.toFixed(1)} s after the one before`,
    `lasted ${s1(v.ms)}`,
    v.driveTurns
      ? `drove the antenna ${v.driveTurns}×, ${s1(v.driveMs)} in all, longest ${s1(v.longestDriveMs)}, at ${ppmText(v.drivePpm)}`
      : "never drove the antenna",
    v.stockTurns ? `stock ${v.stockTurns}×` : "",
    v.reader === null
      ? v.looks
        ? "couldn't measure the reader"
        : "didn't measure the reader"
      : `reader ${ppmText(v.reader)}, signal ${v.ripple}`,
    `${v.looks} measurement${v.looks === 1 ? "" : "s"}, ${v.refused} refused`,
    v.knew === null ? "knew no reader" : `knew a reader at ${ppmText(v.knew)}`,
    v.mode,
  ]
    .filter(Boolean)
    .join(", ");

const relevant = (s) => FSK_TYPES.has(s.lfType) || s.total > 0;

// Plain text for pasting into a chat
export function report(r, firmware) {
  const lines = [`CU firmware ${firmware}, active slot ${r.active + 1}`];
  for (const s of r.slots.filter(relevant)) {
    lines.push(
      `slot ${s.slot + 1}: ${lfName(s.lfType)}, ${presetName(s.preset)}, ${s.learned === null ? "no reader learned" : `learned a reader at ${ppmText(s.learned)}`}, tries recorded: ${s.total}`,
    );
    const first = s.total - s.visits.length;
    s.visits.forEach((v, i) =>
      lines.push(`  ${first + i + 1}. ${visitText(v)}`),
    );
  }
  return lines.join("\n");
}
