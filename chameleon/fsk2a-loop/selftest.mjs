// node selftest.mjs: checks loop.js on made-up layouts. Never put a real card's bits here: the repo is public.
import assert from "node:assert/strict";
import * as L from "./loop.js";

let seed = 7;
const rand = () => (seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32;
const bitsOf = (n) => Array.from({ length: n }, () => (rand() < 0.5 ? 0 : 1));

// The 7-block shape: 32 zeros, 4 ones, 94 Manchester data bits, sent as blocks 1-7 starting at the ones.
function blocksOf(layout) {
  const loop = L.loopBits(layout);
  const turned = [...loop.slice(layout.zeros), ...loop.slice(0, layout.zeros)];
  const blocks = [];
  for (let i = 0; i < turned.length; i += 32)
    blocks.push(L.hex(turned.slice(i, i + 32)));
  return blocks;
}

let checked = 0;
for (let t = 0; t < 300; t++) {
  const data = bitsOf(94);
  // a frame whose last data bit is 1 ends in 10, so a zero sits just before the zero run
  const layout = { zeros: 32, ones: 4, manchester: true, data };
  const blocks = blocksOf(layout);
  assert.equal(blocks.length, 7);
  const found = L.fromBlocks(blocks);
  assert.deepEqual(found, layout, `turn ${t}`);
  const bytes = L.encode(layout);
  assert.equal(bytes.length, 16);
  assert.deepEqual(L.decode(bytes), layout);
  assert.deepEqual(L.parseBits(L.hex(data), "hex", 94), data);
  assert.deepEqual(L.parseBits(data.join(""), "bin"), data);
  checked++;
}

// Plain bits, other run lengths
for (let t = 0; t < 100; t++) {
  const layout = {
    zeros: 8 + Math.floor(rand() * 40),
    ones: 1 + Math.floor(rand() * 6),
    manchester: rand() < 0.5,
    data: bitsOf(1 + Math.floor(rand() * 96)),
  };
  if (L.problem(layout)) continue;
  assert.deepEqual(L.decode(L.encode(layout)), layout);
  checked++;
}

assert.equal(
  L.loopLength({ zeros: 32, ones: 4, manchester: true, data: bitsOf(94) }),
  224,
);
assert.match(
  L.problem({ zeros: 32, ones: 4, manchester: true, data: bitsOf(97) }),
  /up to 96/,
);
assert.match(
  L.problem({ zeros: 200, ones: 4, manchester: true, data: bitsOf(40) }),
  /up to 256/,
);
assert.throws(() => L.parseBits("12xz", "hex"), /hex takes/);
assert.throws(() => L.parseBits("012", "bin"), /binary takes/);
assert.deepEqual(L.parseBits("00000000", "hex").length, 32);
assert.throws(() => L.fromBlocks(["00000000", "1234"]), /block 2/);
console.log(`ok: ${checked} layouts`);
