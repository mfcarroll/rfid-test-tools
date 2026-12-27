// The auto page (index.html). ../common/fsk-page.js runs the page. This file adds a choice of slots and modes, and
// what each slot recorded at the readers it met.

import { fskPage } from "../common/fsk-page.js";
import * as F from "../common/fsk.js";
import { $, log } from "../../common/page.js";
import * as X from "./turns.js";

// The mode choices, each named. A mode set elsewhere that isn't among the choices still shows, as itself.
function modeSelect(value) {
  const sel = document.createElement("select");
  const choices = X.CHOICES.includes(value) ? X.CHOICES : [value, ...X.CHOICES];
  for (const p of choices) sel.append(new Option(X.presetName(p), String(p)));
  sel.value = String(value);
  return sel;
}

const setMode = (page, slot, preset) =>
  page.cu().ok(X.CMD_OPTIONS, X.reqOptions(slot, preset));

const page = fskPage({
  name: "auto",
  presets: X,
  device: X.device,
  firmware: {
    test: {
      zip: "firmware/exp-lf-thin-fsk-printer-test-2-a378dccd-ultra-dfu-app.zip",
      name: "test firmware (lf-thin-fsk-printer-test-2 a378dccd)",
      version: "v2.3.0-441-ga378dcc",
      time: "2026-12-27T21:02:38Z", // the commit time, in UTC
    },
    stock: {
      zip: "../common/firmware/stock-v2.3.0-ultra-dfu-app.zip",
      name: "stock v2.3.0",
    },
  },
  lacks: "isn't this page's test firmware",
  flashIt: "the test firmware",
  plan: X.PLANS[4],
  hasResults: (r) => r.slots.some((s) => s.fields),
  setMode,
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
    const sel = modeSelect(page.plan.get(s.slot) ?? s.preset);
    sel.disabled = !page.plan.has(s.slot);
    sel.onchange = () => page.plan.set(s.slot, Number(sel.value));
    td(sel);
  },

  // A slot's mode changes at once, from the results.
  resultMode(page, s, td) {
    const cell = td("");
    const sel = modeSelect(s.preset);
    sel.onchange = () =>
      page.run("set mode", async () => {
        await setMode(page, s.slot, Number(sel.value));
        await page.cu().ok(F.CMD.SLOT_DATA_CONFIG_SAVE);
        page.refresh(await page.exp(F.reqQuery()));
        log(
          `slot ${s.slot + 1}: mode ${X.presetName(Number(sel.value))}, saved`,
        );
      });
    cell.append(sel);
    if (!F.FSK_TYPES.has(s.lfType)) cell.className = "dim";
  },
  resultCells(page, s, td) {
    td(
      s.learned === null ? "–" : `${s.learned > 0 ? "+" : ""}${s.learned} ppm`,
      s.learned === null ? "dim" : "",
    );
    const drove = s.visits.filter((v) => v.driveTurns).length;
    td(
      s.visits.length ? `${drove} of the last ${s.visits.length}` : "–",
      s.visits.length ? "" : "dim",
    );
  },
  saveExtra: () => ({
    visits: shown?.slots
      .filter((s) => s.total)
      .map(({ slot, preset, learned, total, visits }) => ({
        slot,
        mode: X.presetName(preset),
        learned,
        total,
        visits,
      })),
  }),
  renderDone(page, r, fw) {
    shown = r;
    $("live").textContent = `Firmware ${fw}. Active slot ${r.active + 1}.`;
    const text = r.slots
      .filter((s) => s.total)
      .map((s) =>
        [
          `Slot ${s.slot + 1}, ${X.presetName(s.preset)}`,
          ...s.visits.map(
            (v, i) =>
              `  ${s.total - s.visits.length + i + 1}. ${X.visitText(v)}`,
          ),
        ].join("\n"),
      )
      .join("\n\n");
    $("visits").textContent = text || "No visits recorded.";
    $("visits").className = text ? "" : "dim";
  },
});
/** @type {Awaited<ReturnType<typeof X.device.read>> | undefined} */
var shown; // the results on the page, for the saved report

// The test plans: the modes to compare, in slots 1 to n.
for (const n of [4, 5])
  $(`plan${n}`).onclick = () => {
    page.plan.clear();
    X.PLANS[n].forEach((mode, i) => page.plan.set(i, mode));
    page.renderPlan();
  };
