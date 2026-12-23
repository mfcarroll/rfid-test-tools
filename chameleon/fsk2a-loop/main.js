// The FSK2a loop page (index.html): connecting the CU, building the loop from a frame or from T5577 blocks, and
// loading it into a slot.

import { STATUS_INVALID_CMD } from "../common/cu.js";
import {
  bindFlashButtons,
  buildText,
  isBuild,
  showFirmware,
} from "../common/flash-ui.js";
import { openCU, watchDisconnect, cuConnectCard } from "../common/session.js";
import {
  $,
  log,
  showState,
  setDisabled,
  oneAtATime,
  showFooter,
} from "../../common/page.js";
import { parse as parsePresets } from "../common/fsk.js";
import * as L from "./loop.js";

cuConnectCard();

const TEST = {
  zip: "firmware/fsk2a-loop-drives-a9303c9d-ultra-dfu-app.zip",
  name: "the FSK2a loop build",
  version: "v2.3.0-47-ga9303c9",
  time: "2026-12-23T22:15:54Z", // the commit time, in UTC
};
const STOCK = {
  zip: "../common/firmware/stock-v2.3.0-ultra-dfu-app.zip",
  name: "stock v2.3.0",
};
TEST.label = `Flash the FSK2a loop build (${buildText(TEST)})`;

let cu = null,
  fw = "",
  hasType = false,
  hasModes = false; // the firmware plays a loop slot in the modes of L.MODES

const setState = (state) =>
  showState(state, { connect: ["current"], ready: ["done", "current"] });

const CONTROLS = [
  "load",
  "setup4",
  "results4",
  "reconnect",
  "useBlocks",
  "flashTest",
  "flashStock",
  "flashFile",
];
const { run, isBusy } = oneAtATime((busy) => {
  setDisabled(CONTROLS, busy);
  if (!busy) {
    $("load").disabled = !hasType;
    $("setup4").disabled = $("results4").disabled = !hasModes;
  }
});

// ---------------------------------------------------------------- the layout

// The layout in the form, or the reason it can't be sent.
function formLayout() {
  const count = $("nbits").value === "" ? undefined : Number($("nbits").value);
  const data = L.parseBits($("frame").value, $("format").value, count);
  const layout = {
    zeros: Number($("zeros").value),
    ones: Number($("ones").value),
    manchester: $("manchester").checked,
    data,
  };
  const why = L.problem(layout);
  if (why) throw new Error(why);
  return layout;
}

function describe(l) {
  const n = L.loopLength(l);
  // RF/50 at 125 kHz: 0.4 ms a bit
  return (
    `${n}-bit loop: ${l.zeros} zeros, ${l.ones} ones, then ${l.data.length} data bits` +
    `${l.manchester ? `, sent as ${2 * l.data.length} Manchester bits` : ""}. One loop takes ${(n * 0.4).toFixed(1)} ms.`
  );
}

function showPreview() {
  try {
    $("preview").textContent = describe(formLayout());
    $("preview").classList.remove("warn");
  } catch (e) {
    $("preview").textContent = $("frame").value.trim() ? e.message : "";
    $("preview").classList.add("warn");
  }
}
for (const id of ["frame", "format", "nbits", "zeros", "ones", "manchester"])
  $(id).addEventListener("input", showPreview);

$("useBlocks").onclick = () => {
  try {
    const blocks = $("blocks")
      .value.split(/[\s,;]+/)
      .filter(Boolean);
    const l = L.fromBlocks(blocks);
    $("frame").value = L.hex(l.data);
    $("format").value = "hex";
    $("nbits").value = String(l.data.length);
    $("zeros").value = String(l.zeros);
    $("ones").value = String(l.ones);
    $("manchester").checked = l.manchester;
    $("blockinfo").textContent =
      `Found: ${describe(l)} The fields above now hold it.`;
    $("blockinfo").classList.remove("warn");
  } catch (e) {
    $("blockinfo").textContent = e.message;
    $("blockinfo").classList.add("warn");
  }
  showPreview();
};

// ---------------------------------------------------------------- connect and firmware

async function showSlots() {
  const r = await cu.ok(L.CMD.GET_SLOT_INFO);
  const slots = L.parseSlotInfo(r.data);
  const keep = $("slot").value;
  $("slot").innerHTML = slots
    .map(
      (s, i) =>
        `<option value="${i}">${i + 1}: ${s.lf === L.TAG_TYPE ? L.NICK : L.lfName(s.lf)}</option>`,
    )
    .join("");
  const mine = slots.findIndex((s) => s.lf === L.TAG_TYPE);
  $("slot").value = keep || String(mine >= 0 ? mine : slots.length - 1);
}

const cardsIn = (slots) => {
  const names = slots.map((s) => $("slot").options[s]?.textContent ?? s + 1);
  return names.join(", ");
};

const connectCU = () =>
  run("connect", async () => {
    try {
      cu = await openCU(cu);
      if (!cu) return;
      fw = await cu.version();
    } catch (e) {
      $("fwinfo").textContent = `Couldn't connect: ${e.message}`;
      throw e;
    }
    log(`CU connected, firmware ${fw}`);
    // Firmware without the tag type answers its get command (5091) with "invalid command".
    hasType = (await cu.cmd(L.CMD.GET_EMU)).status !== STATUS_INVALID_CMD;
    hasModes =
      hasType && (await cu.cmd(L.CMD.PRESET)).status !== STATUS_INVALID_CMD;
    $("need4").hidden = hasModes;
    const other = hasType && !isBuild(fw, TEST);
    showFirmware(
      !hasType
        ? `Firmware ${fw} doesn't have the FSK2a loop tag type. Flash the FSK2a loop build below, then connect again.`
        : `Firmware ${fw}.` +
            (other
              ? ` This isn't the build this page has (${buildText(TEST)}).`
              : ""),
      !hasType || other,
    );
    await showSlots();
    setState("ready");
  });

$("connect").onclick = connectCU;
$("reconnect").onclick = connectCU;
watchDisconnect(
  () => cu,
  () => {
    cu = null;
    hasType = hasModes = false;
    setState("connect");
  },
);

bindFlashButtons({
  firmware: { test: TEST, stock: STOCK },
  port: () => cu?.port ?? null,
  release: async () => {
    await cu?.close();
    cu = null;
  },
  busy: () => (isBusy() ? "wait for the current step to finish" : null),
  done: (f) => {
    $("connectinfo").textContent = `Flashed ${f.name}. Connect again.`;
    hasType = hasModes = false;
    setState("connect");
  },
});

// ---------------------------------------------------------------- load

// Puts the loop in slot s, active, as the firmware mode preset (or, on firmware with no modes, as it plays). The caller
// saves.
async function loadSlot(s, bytes, name, preset) {
  // Make the slot active before setting its type. If the slot isn't active, setting its type loads its stored card
  // over the active slot's card in RAM, and the switch away then skips saving the active slot.
  await cu.ok(L.CMD.SET_ACTIVE_SLOT, L.reqSlot(s));
  await cu.ok(L.CMD.SET_SLOT_TAG_TYPE, L.reqSlotType(s, L.TAG_TYPE));
  await cu.ok(L.CMD.SET_SLOT_DATA_DEFAULT, L.reqSlotType(s, L.TAG_TYPE));
  await cu.ok(L.CMD.SET_EMU, bytes);
  await cu.ok(L.CMD.SET_SLOT_ENABLE, L.reqEnableLf(s));
  // A preset stays with the slot through a change of card, so the one-slot load clears it.
  if (hasModes) await cu.ok(L.CMD.PRESET, L.reqPreset(s, preset));
  await cu.ok(L.CMD.SET_SLOT_TAG_NICK, L.reqNickLf(s, name));
}

// Reads the active slot's loop back and checks it against what the page sent.
async function checkSlot(s, bytes) {
  const { data } = await cu.ok(L.CMD.GET_EMU);
  if (data.length !== 16 || !data.every((b, i) => b === bytes[i]))
    throw new Error(
      `slot ${s + 1} reads back different data from what was sent`,
    );
}

$("load").onclick = () =>
  run("load", async () => {
    let layout;
    try {
      layout = formLayout();
    } catch (e) {
      $("loadinfo").textContent = e.message;
      return;
    }
    const s = Number($("slot").value);
    if (
      !confirm(
        `Replace slot ${s + 1}'s LF card with this loop and make the slot active?`,
      )
    )
      return;
    const bytes = L.encode(layout);
    await cu.ok(L.CMD.CHANGE_DEVICE_MODE, L.reqMode(false));
    await loadSlot(s, bytes, L.NICK, L.UNSET);
    await cu.ok(L.CMD.SLOT_DATA_CONFIG_SAVE, undefined, 10);
    await checkSlot(s, bytes);
    // The log keeps the layout, not the bits: it may be pasted somewhere.
    const msg = `Slot ${s + 1} holds the loop and is active. ${describe(layout)}`;
    log(msg);
    $("loadinfo").textContent = msg;
    await showSlots();
  });

// ---------------------------------------------------------------- the four-slot door test

$("setup4").onclick = () =>
  run("four slots", async () => {
    let layout;
    try {
      layout = formLayout();
    } catch (e) {
      $("info4").textContent = e.message;
      return;
    }
    const first = Number($("slots4").value);
    const slots = L.MODES.map((_, i) => first + i);
    if (
      !confirm(
        `Replace the LF cards in slots ${first + 1} to ${first + 4} with this loop, and turn HF off in them? They hold now: ${cardsIn(slots)}.`,
      )
    )
      return;
    const bytes = L.encode(layout);
    await cu.ok(L.CMD.CHANGE_DEVICE_MODE, L.reqMode(false));
    for (const [i, s] of slots.entries()) {
      const m = L.MODES[i];
      await loadSlot(s, bytes, `Loop: ${m.name}`, m.preset);
      await cu.ok(L.CMD.SET_SLOT_ENABLE, L.reqDisableHf(s));
    }
    await cu.ok(L.CMD.SLOT_DATA_CONFIG_SAVE, undefined, 10);
    // Turning HF off in the active slot takes effect when the slot loads again, so end on the first slot, not the last.
    for (const s of [...slots].reverse()) {
      await cu.ok(L.CMD.SET_ACTIVE_SLOT, L.reqSlot(s));
      await checkSlot(s, bytes);
    }
    const presets = parsePresets((await cu.ok(L.CMD.PRESET)).data);
    for (const [i, s] of slots.entries())
      if (presets.slots[s].preset !== L.MODES[i].preset)
        throw new Error(`slot ${s + 1} didn't keep its mode`);
    // Clears the fields the slots saw and the readers they learned, for the results.
    await cu.ok(L.CMD.PRESET, L.reqClear());
    const msg = `Slots ${first + 1} to ${first + 4} hold the loop, HF off. Slot ${first + 1} is active. ${describe(layout)}`;
    log(msg);
    $("info4").textContent = msg;
    await showSlots();
  });

$("results4").onclick = () =>
  run("results", async () => {
    const r = parsePresets((await cu.ok(L.CMD.PRESET)).data);
    const ppm = L.learnedPpm((await cu.ok(L.CMD.LEARNED)).data);
    const lines = r.slots
      .filter((s) => s.lfType === L.TAG_TYPE)
      .map((s) => {
        const mode = L.MODES.find((m) => m.preset === s.preset);
        const learned = ppm[s.slot];
        return (
          `Slot ${s.slot + 1}, ${mode?.name ?? `mode 0x${s.preset.toString(16)}`}: ${s.fields} fields seen` +
          (learned === null
            ? ""
            : `, reader ${learned > 0 ? "+" : ""}${learned.toFixed(1)} ppm`)
        );
      });
    const text = [`Firmware ${fw}`, ...lines].join("\n");
    $("report4").textContent = lines.length ? text : "No slot holds the loop.";
    $("report4").hidden = false;
    log(text);
  });

setState("connect");
showPreview();
showFooter();
