// Times Chameleon Ultra replies over Web Bluetooth, the same runs as the research script blebench.py: 100 hw version,
// 100 reads of 32 emulator blocks (a 522-byte reply), 20 replies of 4,096 bytes (test command 3171), and the link
// report (test command 3170) before and after. The block data is counted and dropped, never shown.

import { BleCU, hasWebBluetooth, requestCU } from "../../common/ble.js";
import { STATUS_SUCCESS } from "../../common/cu.js";

/** @type {(id: string) => any} */
const $ = (id) => document.getElementById(id);
let cu = null;

const say = (s) => ($("status").textContent = s);
const show = (s) => ($("out").textContent += s + "\n");

function stats(xs) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  const ms = (x) => Math.round(x * 10000) / 10;
  return {
    n: s.length,
    median_ms: ms(q(0.5)),
    mean_ms: ms(s.reduce((a, b) => a + b, 0) / s.length),
    p10_ms: ms(q(0.1)),
    p90_ms: ms(q(0.9)),
  };
}

// Test command 3170: RAM start and need, then the link as the SoftDevice reported it.
async function report() {
  const r = await cu.cmd(3170);
  if (r.status !== STATUS_SUCCESS || r.data.length < 28)
    return { report: `status 0x${r.status.toString(16)}` };
  const v = new DataView(r.data.buffer, r.data.byteOffset, r.data.byteLength);
  const u16 = (o) => v.getUint16(o);
  return {
    ram_spare: v.getUint32(0) - v.getUint32(4),
    nus_len: u16(8),
    interval_ms: u16(10) * 1.25,
    latency: u16(12),
    timeout_ms: u16(14) * 10,
    dl_tx: u16(16),
    dl_rx: u16(18),
    phy_tx: r.data[24],
    phy_rx: r.data[25],
  };
}

async function timed(n, cmd, data, want, timeoutS) {
  const t = [];
  let fails = 0;
  for (let i = 0; i < n; i++) {
    try {
      const r = await cu.cmd(cmd, data, timeoutS);
      if (
        r.status === STATUS_SUCCESS &&
        (want === null || r.data.length === want)
      )
        t.push(r.ta - r.tb);
      else fails++;
    } catch {
      fails++;
    }
  }
  return { t, fails };
}

async function run() {
  $("run").disabled = true;
  const label = $("label").value.trim() || "run";
  try {
    const git = await cu.version();
    const before = await report();
    show(`${label}  ${git}  link ${JSON.stringify(before)}`);
    say("Timing hw version (100)…");
    const ver = await timed(100, 1000, undefined, null, 3);
    say("Timing 512-byte reads (100)…");
    const blk = await timed(100, 4008, Uint8Array.of(0, 32), 512, 3);
    say("Timing 4 KB replies (20)…");
    const bulk = await timed(20, 3171, Uint8Array.of(0x10, 0x00), 4096, 10);
    const after = await report();
    const kBps = (x, size) =>
      x.t.length
        ? Math.round(
            (size * x.t.length) / x.t.reduce((a, b) => a + b, 0) / 10,
          ) / 100
        : null;
    const rec = {
      label,
      git,
      ua: navigator.userAgent,
      t: new Date().toISOString(),
      link: after,
      version_rt: stats(ver.t),
      read512: stats(blk.t),
      read512_kBps: kBps(blk, 512),
      bulk4096: stats(bulk.t),
      bulk_kBps: kBps(bulk, 4096),
      fails: ver.fails + blk.fails + bulk.fails,
    };
    show(
      `  hw version ${rec.version_rt?.median_ms} ms · 512 B ${rec.read512_kBps} KB/s · 4 KB ${rec.bulk_kBps} KB/s · fails ${rec.fails}`,
    );
    $("json").value += JSON.stringify(rec) + "\n";
    say("Done. Copy the results when every run is in.");
  } catch (e) {
    say(`Stopped: ${e.message}`);
  } finally {
    $("run").disabled = !cu;
  }
}

$("connect").onclick = async () => {
  if (!hasWebBluetooth()) return say("This browser has no Web Bluetooth.");
  try {
    if (cu) await cu.close();
    cu = new BleCU();
    cu.ongone = () => {
      say("The Bluetooth link dropped. Connect again.");
      $("run").disabled = true;
    };
    await cu.open(await requestCU());
    say(`Connected: ${await cu.version()}`);
    $("run").disabled = false;
  } catch (e) {
    cu = null;
    say(`Not connected: ${e.message}`);
  }
};
$("run").onclick = run;
$("copy").onclick = async () => {
  $("json").select();
  try {
    await navigator.clipboard.writeText($("json").value);
    say("Copied.");
  } catch {
    say("Select the text below and copy it.");
  }
};
