// Chameleon Ultra over Web Serial: framing, a one-command-at-a-time client, and DFU flashing. ble.js has the
// Bluetooth link.
// No DOM in here. Pages pass callbacks for progress.

const nowS = () => (performance.timeOrigin + performance.now()) / 1000;

export const CMD_GET_GIT_VERSION = 1017;
export const STATUS_SUCCESS = 0x68;
export const STATUS_INVALID_CMD = 0x67;
export const SOF = 0x11;

// ---------------------------------------------------------------- framing (chameleon_com.py, big-endian)
// SOF, LRC1, cmd u16, status u16, len u16, LRC2, data, LRC3. Each LRC covers every byte before it.

export function lrc(bytes, end = bytes.length) {
  let s = 0;
  for (let i = 0; i < end; i++) s = (s + bytes[i]) & 0xff;
  return (0x100 - s) & 0xff;
}

export function makeFrame(cmd, status = 0, data = new Uint8Array(0)) {
  const f = new Uint8Array(10 + data.length);
  f[0] = SOF;
  f[1] = lrc(f, 1);
  f[2] = cmd >> 8;
  f[3] = cmd & 0xff;
  f[4] = status >> 8;
  f[5] = status & 0xff;
  f[6] = data.length >> 8;
  f[7] = data.length & 0xff;
  f[8] = lrc(f, 8);
  f.set(data, 9);
  f[9 + data.length] = lrc(f, 9 + data.length);
  return f;
}

// The byte-stream parser resynchronises on a bad LRC by dropping one byte, as chameleon_com.py does.
export class FrameParser {
  constructor() {
    this.buf = [];
  }
  push(chunk) {
    for (const b of chunk) this.buf.push(b);
    const out = [];
    for (;;) {
      while (this.buf.length && this.buf[0] !== SOF) this.buf.shift();
      if (this.buf.length < 9) break;
      const b = this.buf;
      if (b[1] !== lrc(b, 1) || b[8] !== lrc(b, 8)) {
        b.shift();
        continue;
      }
      const len = (b[6] << 8) | b[7];
      if (b.length < 10 + len) break;
      if (b[9 + len] !== lrc(b, 9 + len)) {
        b.shift();
        continue;
      }
      out.push({
        cmd: (b[2] << 8) | b[3],
        status: (b[4] << 8) | b[5],
        data: Uint8Array.from(b.slice(9, 9 + len)),
      });
      this.buf = b.slice(10 + len);
    }
    return out;
  }
  // Drop the bytes of a frame that hasn't completed.
  reset() {
    this.buf = [];
  }
}

// ---------------------------------------------------------------- client

// One command at a time over any link. A subclass sends bytes with send() and passes what arrives to feed().
export class FrameClient {
  constructor() {
    this.parser = new FrameParser();
    this.pending = null;
  }
  feed(chunk) {
    const ta = nowS();
    for (const f of this.parser.push(chunk)) {
      const p = this.pending;
      if (p && f.cmd === p.cmd) {
        this.pending = null;
        clearTimeout(p.timer);
        p.resolve({ ...f, ta });
      }
    }
  }
  fail(e) {
    this.pending?.reject(e);
    this.pending = null;
  }
  /** @param {Uint8Array} bytes @returns {Promise<void>} */
  async send(bytes) {
    throw new Error("send() not implemented");
  }
  // The reply, with tb and ta: local times just before sending and when the reply arrived.
  async cmd(cmd, data = new Uint8Array(0), timeoutS = 3) {
    if (this.pending) throw new Error("command already in flight");
    const reply = new Promise((resolve, reject) => {
      this.pending = {
        cmd,
        resolve,
        reject,
        timer: setTimeout(() => {
          this.pending = null;
          // If the link lost bytes of a reply, the parser holds a frame that will never complete, and it would take
          // every later reply as more of that frame. Web Serial on macOS has lost bytes of ~4 KB replies.
          this.parser.reset();
          reject(new Error(`no reply to ${cmd}`));
        }, timeoutS * 1000),
      };
    });
    const tb = nowS();
    await this.send(makeFrame(cmd, 0, data));
    return { ...(await reply), tb };
  }
  // The reply, or an error if its status isn't success.
  async ok(cmd, data, timeoutS) {
    const r = await this.cmd(cmd, data, timeoutS);
    if (r.status !== STATUS_SUCCESS)
      throw new Error(
        `command ${cmd} returned status 0x${r.status.toString(16)}`,
      );
    return r;
  }
  async version() {
    const r = await this.cmd(CMD_GET_GIT_VERSION);
    return r.status === STATUS_SUCCESS
      ? new TextDecoder().decode(r.data)
      : `? (status 0x${r.status.toString(16)})`;
  }
}

export class SerialCU extends FrameClient {
  /** @param {SerialPort} port */
  async open(port) {
    this.port = port;
    // A large read buffer: the interactive trace reply is one ~3.9 KB frame, well over Web Serial's small default
    // buffer, and a big burst over USB can outrun the read loop and drop bytes with the default. Other pages read in
    // small pieces, so they never hit it.
    await port.open({ baudRate: 115200, bufferSize: 1 << 16 });
    this.reader = port.readable.getReader();
    this.writer = port.writable.getWriter();
    this.loop();
  }
  async loop() {
    try {
      for (;;) {
        const { value, done } = await this.reader.read();
        if (done) break;
        this.feed(value);
      }
    } catch (e) {
      this.fail(e);
    }
  }
  async send(bytes) {
    await this.writer.write(bytes);
  }
  async close() {
    try {
      this.reader.cancel();
      this.reader.releaseLock();
      this.writer.releaseLock();
      await this.port.close();
    } catch {}
  }
}

// ---------------------------------------------------------------- flashing

// chameleon-ultra.js does the Nordic DFU, over USB or Bluetooth. The CU reboots into its bootloader, which is a
// different device with its own permission. Over USB, Chrome remembers the ports it has been allowed and asks for the
// bootloader only the first time. After that the flasher finds it. Over Bluetooth, the bootloader uses another
// address, and the person picks it each time. The library always opens the browser's picker, and connectTo() answers
// the picker with a known port or device instead.
const CUJS = "https://cdn.jsdelivr.net/npm/chameleon-ultra.js@0.4.7";
const DFU_USB = { usbVendorId: 0x1915, usbProductId: 0x521f };
let lib = null;
let bleAdapter = null;

// The library's Bluetooth adapter calls BluetoothUUID while its module loads. In a browser with Web Bluetooth off,
// such as Brave by default, that import throws. loadFlashLib() must leave the adapter out, or USB flashing fails too.
// loadBleAdapter() loads it for a Bluetooth flash.
export async function loadFlashLib() {
  if (!lib) {
    const [core, ws, dz] = await Promise.all([
      import(`${CUJS}/+esm`),
      import(`${CUJS}/plugin/WebserialAdapter/+esm`),
      import(`${CUJS}/plugin/DfuZip/+esm`),
    ]);
    lib = { ...core, WebserialAdapter: ws.default, DfuZip: dz.default };
  }
  return lib;
}

// Whether this browser can flash over Bluetooth: the library's Bluetooth adapter needs BluetoothUUID as well.
export const canFlashOverBluetooth = () =>
  "bluetooth" in navigator && typeof BluetoothUUID !== "undefined";

async function loadBleAdapter() {
  bleAdapter ??= (await import(`${CUJS}/plugin/WebbleAdapter/+esm`)).default;
  return bleAdapter;
}

// known is a SerialPort or a BluetoothDevice the page already has.
async function connectTo(ultra, known) {
  if (!known) return await ultra.connect();
  const api = "gatt" in known ? navigator.bluetooth : navigator.serial;
  const ask = "gatt" in known ? "requestDevice" : "requestPort";
  api[ask] = async () => known;
  try {
    await ultra.connect();
  } finally {
    delete api[ask];
  }
}

async function findBootloader(timeoutS = 10) {
  for (
    const end = Date.now() + timeoutS * 1000;
    Date.now() < end;
    await new Promise((r) => setTimeout(r, 500))
  ) {
    for (const p of await navigator.serial.getPorts()) {
      const i = p.getInfo();
      if (
        i.usbVendorId === DFU_USB.usbVendorId &&
        i.usbProductId === DFU_USB.usbProductId
      )
        return p;
    }
  }
  return null;
}

// One flash. start(known) returns true once the firmware is written. start() returns false when the browser needs the
// person to pick or allow the bootloader, and then the page calls allowBootloader() from a click. If a Bluetooth
// flash stops part-way, allowBootloader() carries on from where the CU stopped.
// fw is { name, zip } for a package the page serves, or { name, data } with the package's bytes (a file the person
// picked). ble picks the link: Bluetooth if true, USB if false.
export class Flasher {
  constructor(fw, { log, status, ble = false }) {
    this.fw = fw;
    this.log = log;
    this.status = status;
    this.ble = ble;
    // true once writing has started: the CU may now have no firmware until a flash finishes
    this.writing = false;
  }
  async start(known) {
    const L = await loadFlashLib();
    this.ultra = new L.ChameleonUltra();
    const Adapter = this.ble ? await loadBleAdapter() : L.WebserialAdapter;
    this.adapter = new Adapter();
    await this.ultra.use(this.adapter);
    await connectTo(this.ultra, known); // with nothing known, the picker needs the person's click
    const ab = this.fw.data ?? (await (await fetch(this.fw.zip)).arrayBuffer());
    const zip = new L.DfuZip(L.Buffer.fromView(new Uint8Array(ab)));
    this.image = await zip.getAppImage();
    if (!this.image)
      throw new Error(`${this.fw.name} has no application image`);
    if (this.ultra.isDfu()) {
      await this.write();
      return true;
    }
    if ((await this.ultra.cmdGetDeviceModel()) !== L.DeviceModel.ULTRA)
      throw new Error("this firmware is for the Chameleon Ultra, not the Lite");
    this.log(
      `flash: CU on ${await this.ultra.cmdGetGitVersion()}, rebooting it into the bootloader`,
    );
    await this.ultra.cmdDfuEnter();
    if (this.ble) return false;
    this.status("waiting for the bootloader…");
    const dfuPort = await findBootloader();
    if (!dfuPort) return false;
    await connectTo(this.ultra, dfuPort);
    await this.write();
    return true;
  }
  async allowBootloader() {
    await this.ultra.connect();
    if (!this.ultra.isDfu())
      throw new Error(
        this.ble
          ? "that's the CU itself, not its bootloader (named CU): try again"
          : "that port is the CU itself, not its bootloader: try again",
      );
    await this.write();
  }
  async write() {
    this.log(`flash: writing ${this.fw.name}, ${this.image.body.length} bytes`);
    this.writing = true;
    const onProgress = (p) => {
      if (p.type === 2)
        this.status(`writing ${Math.floor((100 * p.offset) / p.size)} %`);
    };
    this.ultra.emitter.on("progress", onProgress);
    // A phone that locks its screen drops the Bluetooth link, so the page keeps the screen on while it writes.
    const awake = await navigator.wakeLock?.request("screen").catch(() => null);
    if (this.ble) useFastBleWrites(this.ultra, this.adapter, this.log);
    try {
      await this.ultra.dfuUpdateImage(this.image);
    } finally {
      this.ultra.emitter.removeListener("progress", onProgress);
      awake?.release();
    }
    this.writing = false;
    this.log(
      `flash: done; the CU restarts on ${this.fw.name}. Connect it again to check.`,
    );
  }
}

// ---------------------------------------------------------------- faster Bluetooth flashing

// chameleon-ultra.js writes the image to the bootloader in 20-byte packets and sleeps 5 ms after each one. The
// bootloader takes 244 bytes a packet (its MTU is 247), and the page sends that size with no sleep. Chrome refuses a
// write while another is pending, so each packet waits for the one before.
const PACKET = 244;
const SMALL_PACKET = 20;

// The bootloader drops a 4 KB object's last packets if its flash queue is full. The library then sends the object
// again at once, and the bootloader refuses that object's page erase while the queue is still full, which stops the
// flash. Waiting before the resend lets the queue drain.
const RESEND_WAIT_MS = 300;

/**
 * Replaces the library's Bluetooth packet writer and slows its resends, for the flash about to start. A second
 * flash on the same connection wraps the library's own methods again, not the first flash's wrappers.
 * @param {any} ultra the library's ChameleonUltra, connected to the bootloader
 * @param {any} adapter its WebbleAdapter, which holds the bootloader's packet characteristic
 * @param {(msg: string) => void} log
 */
function useFastBleWrites(ultra, adapter, log) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  ultra.fastBleOriginal ??= {
    select: ultra.cmdDfuSelectObject.bind(ultra),
    getCrc: ultra.cmdDfuGetObjectCrc.bind(ultra),
  };
  let size = PACKET;
  // The image bytes the bootloader has confirmed, and the length of the object being written.
  let confirmed = 0;
  let pending = 0;
  ultra.cmdDfuSelectObject = async (type) => {
    const r = await ultra.fastBleOriginal.select(type);
    confirmed = r.offset;
    return r;
  };
  ultra.cmdDfuGetObjectCrc = async () => {
    const r = await ultra.fastBleOriginal.getCrc();
    if (r.offset === confirmed + pending) confirmed = r.offset;
    else {
      log("flash: part of a block went missing, sending it again");
      await sleep(RESEND_WAIT_MS);
    }
    return r;
  };
  ultra.port.dfuWriteObject = async (buf) => {
    pending = buf.length;
    const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.length);
    for (let i = 0; i < bytes.length; i += size) {
      try {
        await adapter.packtChar.writeValueWithoutResponse(
          bytes.slice(i, i + size),
        );
      } catch (e) {
        if (size === SMALL_PACKET) throw e;
        // The browser negotiated a smaller MTU. The object comes back short, and the library sends it again.
        log(
          `flash: this browser refused a ${size}-byte packet, so the flash goes on in ${SMALL_PACKET}-byte ones`,
        );
        size = SMALL_PACKET;
        return;
      }
      // At 20 bytes, keep the library's pace: without a sleep, small packets overrun the bootloader.
      if (size === SMALL_PACKET) await sleep(5);
    }
  };
}
