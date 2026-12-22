// The FSK2a loop page (index.html): connecting the CU, building the loop from a frame or from T5577 blocks, and
// loading it into a slot.

import { STATUS_INVALID_CMD } from "../common/cu.js";
import {
  bindFlashButtons,
  buildText,
  isBuild,
  showFirmware,
} from "../common/flash-ui.js";
import { openCU } from "../common/session.js";
import {
  $,
  log,
  showState,
  setDisabled,
  oneAtATime,
  showFooter,
} from "../../common/page.js";
import * as L from "./loop.js";

const TEST = {
  zip: "firmware/fsk2a-loop-0d0ea507-ultra-dfu-app.zip",
  name: "the FSK2a loop build",
  version: "v2.3.0-151-g0d0ea50",
  time: "2026-12-21T21:20:15Z", // the commit time, in UTC
};
const STOCK = {
  zip: "../common/firmware/stock-v2.3.0-ultra-dfu-app.zip",
  name: "stock v2.3.0",
};
TEST.label = `Flash the FSK2a loop build (${buildText(TEST)})`;

let cu = null,
  fw = "",
  hasType = false;

const setState = (state) =>
  showState(state, { connect: ["current"], ready: ["done", "current"] });

const CONTROLS = [
  "load",
  "reconnect",
  "useBlocks",
  "flashTest",
  "flashStock",
  "flashFile",
];
const { run, isBusy } = oneAtATime((busy) => {
  setDisabled(CONTROLS, busy);
  if (!busy) $("load").disabled = !hasType;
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

const connectCU = () =>
  run("connect", async () => {
    try {
      cu = await openCU(cu);
      if (!cu) return;
      fw = await cu.version();
    } catch (e) {
      $("connectinfo").textContent = `Couldn't connect: ${e.message}`;
      $("fwinfo").textContent = `Couldn't connect: ${e.message}`;
      throw e;
    }
    log(`CU connected, firmware ${fw}`);
    // Firmware without the tag type answers its get command (5091) with "invalid command".
    hasType = (await cu.cmd(L.CMD.GET_EMU)).status !== STATUS_INVALID_CMD;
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
    $("connectinfo").textContent = "Connected";
    $("continue").hidden = false;
    setState("ready");
  });

$("connect").onclick = connectCU;
$("reconnect").onclick = connectCU;
$("continue").onclick = () => setState("ready");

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
    $("continue").hidden = true;
    hasType = false;
    setState("connect");
  },
});

// ---------------------------------------------------------------- load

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
    // Make the slot active before setting its type. If the slot isn't active, setting its type loads its stored card
    // over the active slot's card in RAM, and the switch away then skips saving the active slot.
    await cu.ok(L.CMD.SET_ACTIVE_SLOT, L.reqSlot(s));
    await cu.ok(L.CMD.SET_SLOT_TAG_TYPE, L.reqSlotType(s, L.TAG_TYPE));
    await cu.ok(L.CMD.SET_SLOT_DATA_DEFAULT, L.reqSlotType(s, L.TAG_TYPE));
    await cu.ok(L.CMD.SET_EMU, bytes);
    await cu.ok(L.CMD.SET_SLOT_ENABLE, L.reqEnableLf(s));
    await cu.ok(L.CMD.SET_SLOT_TAG_NICK, L.reqNickLf(s, L.NICK));
    await cu.ok(L.CMD.SLOT_DATA_CONFIG_SAVE, undefined, 10);
    const back = await cu.ok(L.CMD.GET_EMU);
    const same =
      back.data.length === 16 && back.data.every((b, i) => b === bytes[i]);
    if (!same)
      throw new Error("the slot reads back different data from what was sent");
    // The log keeps the layout, not the bits: it may be pasted somewhere.
    const msg = `Slot ${s + 1} holds the loop and is active. ${describe(layout)}`;
    log(msg);
    $("loadinfo").textContent = msg;
    await showSlots();
  });

setState("connect");
showPreview();
showFooter();
