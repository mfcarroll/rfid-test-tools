// The FSK2a loop page (index.html): building the loop from a frame or from T5577 blocks, and choosing the slots it goes
// into and how each one plays it. ../common/fsk-page.js runs the rest of the page: connecting, the slot table's copy
// and check, the results, and slot backups.

import { fskPage } from "../common/fsk-page.js";
import { STATUS_INVALID_CMD, STATUS_SUCCESS } from "../common/cu.js";
import * as F from "../common/fsk.js";
import { CMD_GET_SLOT_INFO, parseSlotInfo } from "../common/slots.js";
import { $, log } from "../../common/page.js";
import * as A from "../auto/auto.js";
import * as L from "./loop.js";
import * as M from "./modes.js";

// ---------------------------------------------------------------- the loop

// The layout in the form, or the reason it can't be sent.
function formLayout() {
  const count = $("nbits").value === "" ? undefined : Number($("nbits").value);
  if (!$("frame").value.trim())
    throw new Error("Enter the loop's data bits first, or its T5577 blocks.");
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

// ---------------------------------------------------------------- the slots

function modeSelect(value) {
  const sel = document.createElement("select");
  const choices = M.MODES.map((m) => m.preset);
  if (!choices.includes(value)) choices.unshift(value);
  for (const p of choices) sel.append(new Option(M.presetName(p), String(p)));
  sel.value = String(value);
  return sel;
}

const HF_TEXT = { none: "–", on: "on", off: "off" };

const page = fskPage({
  name: "fsk2a-loop",
  presets: M,
  firmware: {
    test: {
      zip: "firmware/fsk2a-loop-drives-a9303c9d-ultra-dfu-app.zip",
      name: "the FSK2a loop build",
      version: "v2.3.0-47-ga9303c9",
      time: "2026-12-23T22:15:54Z", // the commit time, in UTC
    },
    stock: {
      zip: "../common/firmware/stock-v2.3.0-ultra-dfu-app.zip",
      name: "stock v2.3.0",
    },
  },
  lacks: "doesn't have the FSK2a loop's four modes",
  flashIt: "the test firmware",
  plan: [],
  cards: { [L.TAG_TYPE]: [L.CMD_GET_EMU, L.CMD_SET_EMU, L.DATA_SIZE] },
  source: {
    label: "the loop entered above",
    type: L.TAG_TYPE,
    card: () => L.encode(formLayout()),
  },
  backupHf: true,
  hasResults: (r) =>
    r.slots.some((s) => s.lfType === L.TAG_TYPE && s.fields > 0),
  // What the slots learned and the last fields (command 3130), and each slot's HF side.
  async readMore(cu, req = new Uint8Array(0)) {
    // The auto page's firmware has the modes, but answers the loop's own command with "invalid command".
    if ((await cu.cmd(L.CMD_GET_EMU)).status === STATUS_INVALID_CMD)
      throw Object.assign(new Error("this firmware has no FSK2a loop"), {
        noSupport: true,
      });
    const r = await cu.cmd(A.CMD_QUICK, req);
    if (r.status !== STATUS_SUCCESS)
      throw new Error(`3130 returned status 0x${r.status.toString(16)}`);
    const info = parseSlotInfo((await cu.ok(CMD_GET_SLOT_INFO)).data);
    const enabled = (await cu.ok(F.CMD.GET_ENABLED_SLOTS)).data;
    const hf = info.map((s, i) =>
      !s.hf ? "none" : enabled[2 * i] ? "on" : "off",
    );
    return { ...A.parseQuick(r.data), hf };
  },
  // If two or more slots already hold the loop, a setup is there: show it rather than the default.
  connected(page, r) {
    const held = r.slots.filter((s) => s.lfType === L.TAG_TYPE);
    if (held.length < 2) return;
    page.plan.clear();
    for (const s of held) page.plan.set(s.slot, s.preset);
  },
  async setMode(page, slot, preset) {
    const r = await page.exp(F.reqSet(slot, preset));
    if (r.slots[slot].stored !== preset)
      throw new Error(`slot ${slot + 1} didn't keep its mode`);
  },
  confirmModes: " and set their modes",
  confirmNote: () =>
    $("hfoff").checked ? "\n\nHF will be off in these slots." : "",
  // The slot check comes next and loads each of these slots again. HF goes off in a slot when it loads.
  async afterCopy(page) {
    if (!$("hfoff").checked) return;
    for (const s of page.plan.keys())
      await page.cu().ok(F.CMD.SET_SLOT_ENABLE, F.reqEnableHf(s, false));
  },

  planUse(page, s, td) {
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = page.plan.has(s.slot);
    cb.title = `Put the loop into slot ${s.slot + 1}`;
    cb.onchange = () => {
      if (cb.checked)
        page.plan.set(s.slot, M.nextMode(s, page.plan, L.TAG_TYPE));
      else page.plan.delete(s.slot);
      page.renderPlan();
    };
    td(cb);
  },
  planMode(page, s, td) {
    const hf = page.more?.hf[s.slot] ?? "none";
    td(HF_TEXT[hf], hf === "on" ? "" : "dim");
    if (page.plan.has(s.slot)) {
      const sel = modeSelect(page.plan.get(s.slot));
      sel.onchange = () => page.plan.set(s.slot, Number(sel.value));
      td(sel);
    } else if (s.lfType === L.TAG_TYPE) td(M.presetName(s.preset));
    else td("–", "dim");
  },

  // A loop slot's mode changes at once, from the results.
  resultMode(page, s, td) {
    if (s.lfType !== L.TAG_TYPE) return void td("–", "dim");
    const sel = modeSelect(s.preset);
    sel.onchange = () =>
      page.run("set mode", async () => {
        page.refresh(await page.exp(F.reqSet(s.slot, Number(sel.value))));
        log(`slot ${s.slot + 1}: mode ${M.presetName(Number(sel.value))}`);
      });
    td("").append(sel);
  },
  resultCells(page, s, td) {
    const q = page.more?.slots[s.slot];
    const text =
      s.lfType === L.TAG_TYPE && A.learns(s.preset) ? A.quickText(q) : "";
    td(text || "–", text ? "" : "dim");
  },
  saveExtra: (page) => ({ quick: page.more }),
  renderDone(page, r, fw) {
    const m = page.more;
    $("live").textContent =
      `Firmware ${fw}. Active slot ${r.active + 1}. The CU has recorded ${m.total} fields since the last clear.`;
    const show = (id, lines, none) => {
      $(id).textContent = lines.length ? lines.join("\n") : none;
      $(id).className = lines.length ? "" : "dim";
    };
    show(
      "autofields",
      (m.autoLog?.fields ?? []).map(A.autoFieldText),
      "No auto fields recorded.",
    );
    show("fields", m.fields.map(A.fieldText), "No fields recorded.");
  },
});

function setPlan(plan) {
  page.plan.clear();
  for (const [slot, mode] of plan) page.plan.set(slot, mode);
  page.renderPlan();
}
$("plan5").onclick = () => setPlan(M.spread(4));
$("plan1").onclick = () => setPlan(M.spread(0));
$("planNone").onclick = () => setPlan([]);
setPlan(M.spread(4));

// ---------------------------------------------------------------- the form

// Once something is entered, the form is the card to load, not a slot that already holds a loop.
function formChanged() {
  showPreview();
  $("src").value = "page";
  page.renderPlan();
}
for (const id of ["frame", "format", "nbits", "zeros", "ones", "manchester"])
  $(id).addEventListener("input", formChanged);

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
      `Found: ${describe(l)} The fields below now hold it.`;
    $("blockinfo").classList.remove("warn");
    formChanged();
  } catch (e) {
    $("blockinfo").textContent = e.message;
    $("blockinfo").classList.add("warn");
  }
};

showPreview();
