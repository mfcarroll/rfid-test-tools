// The ways the test firmware plays a loop slot: names for the presets of command 3120 (../common/fsk.js). No DOM, no
// Web Serial in here.

import * as A from "../auto/auto.js";

export const NORMAL = 0x08; // what a loop slot with no preset plays
export const MODES = [
  { name: "Normal", preset: NORMAL },
  { name: "Fresh start", preset: 0x10 },
  { name: "Active drive", preset: 0xd6 },
  { name: "Auto", preset: 0xd7 },
];

const modeOf = (p) => MODES.find((m) => m.preset === p);
// Another page may have left a slot on a preset that isn't one of these four. It keeps the auto page's name.
export const presetName = (p) => modeOf(p)?.name ?? A.presetName(p);
export const presetNick = (lfType, p) => `Loop: ${presetName(p)}`;
export const report = (r, fw, more) => A.report(r, fw, more, presetName);

// The door test: one mode per slot, from slot first (0-based).
export const spread = (first) =>
  new Map(MODES.map((m, i) => [first + i, m.preset]));

// The mode a slot starts on when it is ticked: its own, if it holds the loop, or the first one the plan doesn't have.
/** @param {{ lfType: number, preset: number }} s @param {Map<number, number>} plan @param {number} loopType */
export function nextMode(s, plan, loopType) {
  if (s.lfType === loopType) return s.preset;
  const used = new Set(plan.values());
  return (MODES.find((m) => !used.has(m.preset)) ?? MODES[0]).preset;
}
