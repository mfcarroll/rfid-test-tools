// The auto page (index.html), a copy of ../quicktrim/ for the fork's exp/printer-u1-test build, which adds mode 3, auto.
// ../common/fsk-page.js runs the page. This file adds a choice of slots and modes, setting a slot's mode, the reader
// each auto or quick-learn slot learned, and auto's last fields.

import { fskPage } from "../common/fsk-page.js";
import { STATUS_SUCCESS } from "../common/cu.js";
import * as F from "../common/fsk.js";
import { $, log } from "../../common/page.js";
import * as X from "./auto.js";

// The mode choices, each named, the firmware's default marked. A preset set by another page that isn't among the
// choices still shows, as itself.
function modeSelect(value, defaultPreset) {
  const sel = document.createElement("select");
  const choices = X.CHOICES.includes(value) ? X.CHOICES : [value, ...X.CHOICES];
  choices.forEach((p) =>
    sel.append(
      new Option(
        X.presetName(p) + (p === defaultPreset ? " (default)" : ""),
        String(p),
      ),
    ),
  );
  sel.value = String(value);
  return sel;
}

const page = fskPage({
  name: "auto",
  presets: X,
  firmware: {
    test: {
      zip: "firmware/exp-printer-u1-test-8c6c0c45-ultra-dfu-app.zip",
      name: "test firmware (printer-u1-test 8c6c0c45)",
      version: "v2.3.0-48-g8c6c0c4",
      time: "2026-12-24T07:05:29Z", // the commit time, in UTC
    },
    stock: {
      zip: "../common/firmware/stock-v2.3.0-ultra-dfu-app.zip",
      name: "stock v2.3.0",
    },
  },
  lacks: "has no auto support",
  flashIt: "the test firmware",
  plan: X.PLANS[3],
  hasResults: (r) => r.slots.some((s) => s.fields),
  // Command 3130: what the quick-learn slots learned, and the last fields. Another test firmware's 3130 reply
  // (the pulse test's, for one) has another layout. The page then shows no quick-learn results, and still connects.
  async readMore(cu, req = new Uint8Array(0)) {
    const r = await cu.cmd(X.CMD_QUICK, req);
    if (r.status !== STATUS_SUCCESS) return null;
    try {
      return X.parseQuick(r.data);
    } catch (e) {
      log(`3130: ${e.message}`);
      return null;
    }
  },
  setMode: (page, slot, preset) => page.exp(F.reqSet(slot, preset)),
  confirmModes: " and set their modes",

  // A tick box per slot: the card goes into the slots ticked.
  planUse(page, s, td, from) {
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = page.plan.has(s.slot);
    cb.disabled = !from;
    const cell = td(cb);
    cb.onchange = () => {
      const sel = cell.parentNode.querySelector("select");
      if (cb.checked) page.plan.set(s.slot, Number(sel.value));
      else page.plan.delete(s.slot);
      page.renderPlan();
    };
  },
  planMode(page, s, td) {
    const sel = modeSelect(page.plan.get(s.slot) ?? s.preset, X.DEFAULT);
    sel.disabled = !page.plan.has(s.slot);
    sel.onchange = () => page.plan.set(s.slot, Number(sel.value));
    td(sel);
  },

  // A slot's mode changes at once, from the results.
  resultMode(page, s, td, r) {
    const cell = td("");
    const sel = modeSelect(s.preset, X.DEFAULT);
    sel.onchange = () =>
      page.run("set mode", async () => {
        page.refresh(await page.exp(F.reqSet(s.slot, Number(sel.value))));
        log(
          `slot ${s.slot + 1}: mode ${X.presetName(Number(sel.value))}, saved`,
        );
      });
    cell.append(sel);
    if (!F.FSK_TYPES.has(s.lfType)) cell.className = "dim";
  },
  resultCells(page, s, td) {
    const q = page.more?.slots[s.slot];
    if (X.learns(s.preset)) {
      const f = q?.learned && X.farOff(q.ppm);
      td(X.quickText(q) || "–", q?.learned ? (f ? "warn" : "") : "dim");
      td(q ? String(q.measures) : "–", q?.measures ? "" : "dim");
    } else {
      td("–", "dim");
      td("–", "dim");
    }
  },
  saveExtra: (page) => ({ quick: page.more }),
  renderDone(page, r, fw) {
    $("farnote").hidden = !r.slots.some((s) => {
      const q = page.more?.slots[s.slot];
      return X.learns(s.preset) && q?.learned && X.farOff(q.ppm);
    });
    const m = page.more;
    $("live").textContent =
      `Firmware ${fw}. Active slot ${r.active + 1}.` +
      (m ? ` The CU has recorded ${m.total} fields since the last clear.` : "");
    $("fields").textContent = m?.fields?.length
      ? m.fields.map(X.fieldText).join("\n")
      : "No fields recorded.";
    $("fields").className = m?.fields?.length ? "" : "dim";
    const a = m?.autoLog?.fields ?? [];
    $("autofields").textContent = a.length
      ? (m.auto
          ? `${m.auto.u1Fields} fields started on the drive, ${m.auto.stockFields} on stock, ${m.auto.swaps} swaps.\n`
          : "") + a.map(X.autoFieldText).join("\n")
      : "No auto fields recorded.";
    $("autofields").className = a.length ? "" : "dim";
  },
});

// The test plans: the modes to compare, in slots 1 to n.
for (const n of [3, 4])
  $(`plan${n}`).onclick = () => {
    page.plan.clear();
    X.PLANS[n].forEach((mode, i) => page.plan.set(i, mode));
    page.renderPlan();
  };
