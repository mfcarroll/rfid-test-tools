// FSK2a loop: the slot data for the experiment's tag type, built from a frame or from T5577 blocks. No DOM, no Web
// Serial in here.
//
// The tag type sends a loop at RF/50, FSK2a: a run of zeros, a run of ones, then the data bits, each sent as a
// Manchester pair (1 as 10, 0 as 01) or as itself. The slot data is 16 bytes: data bit count, zeros, ones, flags
// (bit 0 Manchester), then 12 bytes of data bits, first bit in the top bit.

export const CMD = {
  CHANGE_DEVICE_MODE: 1001, // 1 reader, 0 tag
  SET_ACTIVE_SLOT: 1003,
  SET_SLOT_TAG_TYPE: 1004,
  SET_SLOT_DATA_DEFAULT: 1005,
  SET_SLOT_ENABLE: 1006,
  SET_SLOT_TAG_NICK: 1007,
  SLOT_DATA_CONFIG_SAVE: 1009,
  GET_SLOT_INFO: 1019,
  PRESET: 3120,
  LEARNED: 3130,
  SET_EMU: 5090,
  GET_EMU: 5091,
};
export const TAG_TYPE = 290;
export const NICK = "FSK2a loop";
export const MAX_DATA_BITS = 96;
export const MAX_LOOP_BITS = 256;
const SENSE_LF = 1;
const SENSE_HF = 2;
const MANCHESTER = 1;

export { lfName, parseSlotInfo } from "../common/slots.js";

export const reqMode = (reader) => Uint8Array.of(reader ? 1 : 0);
export const reqSlot = (slot) => Uint8Array.of(slot);
export const reqSlotType = (slot, type) =>
  Uint8Array.of(slot, type >> 8, type & 0xff);
export const reqEnableLf = (slot) => Uint8Array.of(slot, SENSE_LF, 1);
export const reqDisableHf = (slot) => Uint8Array.of(slot, SENSE_HF, 0);
export const reqPreset = (slot, preset) => Uint8Array.of(slot, preset);
export const reqClear = () => Uint8Array.of(0xc1); // what the slots learned and the fields they saw

// How a slot plays the loop: the firmware's preset for the slot (command 3120). With no preset set, a loop slot plays
// as NORMAL.
export const UNSET = 0xff;
export const MODES = [
  { name: "Normal", preset: 0x08 },
  { name: "Fresh start", preset: 0x10 },
  { name: "Active drive", preset: 0xd6 },
  { name: "Auto", preset: 0xd7 },
];

// The reader each slot learned, from 3130's reply: its frequency against 125 kHz in ppm, or null.
/** @param {Uint8Array} d */
export function learnedPpm(d) {
  if (d[0] !== 2) throw new Error(`3130 reply version ${d[0]}, not 2`);
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
  // 27 bytes a slot: preset, learned, one result, then the learned ppm x10
  return Array.from({ length: 8 }, (_, s) =>
    d[2 + 27 * s + 1] ? v.getInt32(2 + 27 * s + 3) / 10 : null,
  );
}

export function reqNickLf(slot, name) {
  const b = new TextEncoder().encode(name).slice(0, 32);
  const r = new Uint8Array(2 + b.length);
  r.set([slot, SENSE_LF]);
  r.set(b, 2);
  return r;
}

/**
 * Reads bits from text, as hex or as binary. Spaces, underscores, colons, dashes and a 0x prefix are ignored. With
 * count, keeps that many bits from the start: 94 bits take 24 hex digits, and the last 2 bits are dropped.
 * @param {string} text @param {"hex" | "bin"} format @param {number} [count]
 * @returns {number[]}
 */
export function parseBits(text, format, count) {
  const t = text.replace(/0x/gi, "").replace(/[\s_:-]/g, "");
  if (!t) throw new Error("no bits given");
  let bits;
  if (format === "bin") {
    if (!/^[01]+$/.test(t)) throw new Error("binary takes only 0 and 1");
    bits = [...t].map(Number);
  } else {
    if (!/^[0-9a-f]+$/i.test(t)) throw new Error("hex takes only 0-9 and a-f");
    bits = [...t].flatMap((h) =>
      [3, 2, 1, 0].map((i) => (parseInt(h, 16) >> i) & 1),
    );
  }
  if (count === undefined) return bits;
  if (count > bits.length)
    throw new Error(
      `${count} bits asked for, but there are only ${bits.length}`,
    );
  return bits.slice(0, count);
}

/** @param {{ zeros: number, ones: number, manchester: boolean, data: number[] }} l */
export const loopLength = (l) =>
  l.zeros + l.ones + l.data.length * (l.manchester ? 2 : 1);

/**
 * Checks a layout and returns the reason it can't be sent, or null.
 * @param {{ zeros: number, ones: number, manchester: boolean, data: number[] }} l
 */
export function problem(l) {
  if (!l.data.length) return "no data bits";
  if (l.data.length > MAX_DATA_BITS)
    return `${l.data.length} data bits; the firmware takes up to ${MAX_DATA_BITS}`;
  for (const what of /** @type {const} */ (["zeros", "ones"])) {
    const n = l[what];
    if (!Number.isInteger(n) || n < 0 || n > 255)
      return `the number of ${what} must be 0 to 255`;
  }
  if (loopLength(l) > MAX_LOOP_BITS)
    return `the loop is ${loopLength(l)} bits; the firmware takes up to ${MAX_LOOP_BITS}`;
  return null;
}

/**
 * The bits the tag type sends, one loop.
 * @param {{ zeros: number, ones: number, manchester: boolean, data: number[] }} l
 */
export function loopBits(l) {
  return [
    ...Array(l.zeros).fill(0),
    ...Array(l.ones).fill(1),
    ...l.data.flatMap((b) => (l.manchester ? [b, 1 - b] : [b])),
  ];
}

/**
 * The 16 bytes of slot data for a layout.
 * @param {{ zeros: number, ones: number, manchester: boolean, data: number[] }} l
 */
export function encode(l) {
  const why = problem(l);
  if (why) throw new Error(why);
  const d = new Uint8Array(16);
  d.set([l.data.length, l.zeros, l.ones, l.manchester ? MANCHESTER : 0]);
  l.data.forEach((b, i) => {
    if (b) d[4 + (i >> 3)] |= 0x80 >> (i & 7);
  });
  return d;
}

/** @param {Uint8Array} d */
export function decode(d) {
  if (d.length !== 16)
    throw new Error(`slot data is ${d.length} bytes, not 16`);
  const data = [];
  for (let i = 0; i < d[0]; i++)
    data.push((d[4 + (i >> 3)] >> (7 - (i & 7))) & 1);
  return {
    zeros: d[1],
    ones: d[2],
    manchester: (d[3] & MANCHESTER) !== 0,
    data,
  };
}

/**
 * Finds the layout of a T5577 loop from its blocks, as a tag with that max block sends them: block 1 to the last,
 * then again. The loop is turned so that it starts with the longest run of zeros after which the rest is a run of
 * ones and then valid Manchester pairs. If no turn gives Manchester pairs, the rest is taken as plain bits.
 * @param {string[]} blocks 8 hex digits each, block 1 first
 */
export function fromBlocks(blocks) {
  if (!blocks.length) throw new Error("no blocks given");
  const bits = blocks.flatMap((b, i) => {
    const t = b.replace(/0x/gi, "").replace(/\s/g, "");
    if (!/^[0-9a-f]{8}$/i.test(t))
      throw new Error(`block ${i + 1} isn't 8 hex digits`);
    return parseBits(t, "hex");
  });
  const n = bits.length;
  const at = (i) => bits[(i + n) % n];
  const turns = [];
  for (let s = 0; s < n; s++) {
    if (at(s) !== 0 || (at(s - 1) === 0 && at(s - 2) === 0)) continue;
    let z = 0;
    while (z < n && at(s + z) === 0) z++;
    let most = 0;
    while (z + most < n && at(s + z + most) === 1) most++;
    // A first data bit of 1 starts with a Manchester 1, which runs on from the ones: try one fewer too.
    for (const o of most ? [most, most - 1] : [0]) {
      const rest = [];
      for (let i = z + o; i < n; i++) rest.push(at(s + i));
      turns.push({ zeros: z, ones: o, rest });
    }
  }
  const manchester = turns
    .filter(
      (t) =>
        t.rest.length % 2 === 0 &&
        t.rest.every((b, i) => i % 2 === 1 || b !== t.rest[i + 1]),
    )
    .map((t) => ({
      zeros: t.zeros,
      ones: t.ones,
      manchester: true,
      data: t.rest.filter((_, i) => i % 2 === 0),
    }));
  const plain = turns.map((t) => ({
    zeros: t.zeros,
    ones: t.ones,
    manchester: false,
    data: t.rest,
  }));
  const ok = (ls) =>
    ls.filter((l) => !problem(l)).sort((a, b) => b.zeros - a.zeros);
  const best = ok(manchester)[0] ?? ok(plain)[0];
  if (!best)
    throw new Error(
      "these blocks don't fit the tag type: it needs a run of zeros, a run of ones, and at most 96 data bits",
    );
  return best;
}

// The bits as hex, padded with zeros to whole digits. For showing a layout's data without the person retyping it.
/** @param {number[]} bits */
export function hex(bits) {
  let s = "";
  for (let i = 0; i < bits.length; i += 4) {
    let v = 0;
    for (let j = 0; j < 4; j++) v = (v << 1) | (bits[i + j] ?? 0);
    s += v.toString(16);
  }
  return s;
}
