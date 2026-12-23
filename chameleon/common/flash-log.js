// The CU's flash log, shared by the pages that read it. No DOM in here.
//
// The interactive LF engine and the field measurement keep their results in one log format: a stream of entries, each
// a header word (0xA1, its type, its length in words, 0), the payload padded to whole words, and a trailer word
// (CRC-16/CCITT-FALSE of everything before it, the length again, 0). Each page decodes its own entry types. Both read
// commands (3193 and 3168) take the same request and give the same reply. The two state replies (3192 and 3167) have
// different layouts, and each page parses its own.

import { SerialCU } from "./cu.js";

export const LOG_FORMAT = 1;
export const LOG_STATE = { 1: "erasing", 2: "ready", 3: "full", 4: "broken" };
const ENTRY_MAGIC = 0xa0 + LOG_FORMAT;

// The read request: the stream offset (u32 LE) and the most bytes to send (u16 LE).
export function reqLogRead(offset, max = 4088) {
  const b = new Uint8Array(6);
  const v = new DataView(b.buffer);
  v.setUint32(0, offset, true);
  v.setUint16(4, max, true);
  return b;
}
// The reply: the offset (u32), the stream's end (u32), then the bytes. Null if it is too short to hold both.
export function parseLogReadReply(d) {
  if (d.length < 8) return null;
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
  return {
    offset: v.getUint32(0, true),
    end: v.getUint32(4, true),
    bytes: d.subarray(8),
  };
}

export function crc16(b, n) {
  let c = 0xffff;
  for (let i = 0; i < n; i++) {
    c ^= b[i] << 8;
    for (let k = 0; k < 8; k++)
      c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff;
  }
  return c;
}

// The stream's entries in order, as { type, start, end }: the payload's place in buf, its padding included. An entry
// that fails its checks is skipped word by word, and bad counts each run of such words once.
export function logEntries(buf) {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.length);
  const entries = [];
  let bad = 0,
    inBad = false,
    pos = 0;
  while (pos < buf.length) {
    const n = pos + 8 <= buf.length ? 4 * buf[pos + 2] : 0;
    const ok =
      n >= 8 &&
      buf[pos] === ENTRY_MAGIC &&
      pos + n <= buf.length &&
      buf[pos + n - 2] === buf[pos + 2] &&
      v.getUint16(pos + n - 4, true) === crc16(buf.subarray(pos), n - 4);
    if (!ok) {
      if (!inBad) bad++;
      inBad = true;
      pos += 4;
      continue;
    }
    inBad = false;
    entries.push({ type: buf[pos + 1], start: pos + 4, end: pos + n - 4 });
    pos += n;
  }
  return { entries, bad };
}

// A firmware entry's version string, which ends at the first zero.
export function entryText(buf, { start, end }) {
  const raw = buf.subarray(start, end);
  const z = raw.indexOf(0);
  return new TextDecoder().decode(raw.subarray(0, z < 0 ? raw.length : z));
}

// ---------------------------------------------------------------- reading large replies
//
// The trace, capture and log read-outs page replies of up to ~4 KB, far larger than the other replies. Web Serial on
// macOS loses bytes of replies that large now and then, and the reply then never completes. A whole reply arrives in
// milliseconds, so over USB a read-out waits USB_READ_TIMEOUT_S before it tries again. Over USB, each read-out also
// asks for pieces of about 1 KB, a size that has arrived whole every time. Bluetooth keeps the longer timeouts and the
// firmware's largest pieces: it hasn't lost bytes of 4 KB replies, and each extra piece costs a round trip of about
// 60 ms.
const USB_READ_TIMEOUT_S = 2;
const USB_LOG_PAGE = 1024; // bytes
export const overUsb = (cu) => cu instanceof SerialCU;

// Calls send() up to three times, each with the timeout for the link (longS over Bluetooth), and logs each failure
// under what.
export async function retried(cu, log, what, longS, send) {
  const timeoutS = overUsb(cu) ? USB_READ_TIMEOUT_S : longS;
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return await send(timeoutS);
    } catch (e) {
      lastErr = e;
      log(`${what}: attempt ${attempt} ${e.message}`);
    }
  }
  throw lastErr;
}

// The whole stream, read in pieces with cmd (3193 or 3168).
export async function readLogStream(cu, log, cmd) {
  const parts = [];
  let have = 0;
  for (;;) {
    const from = have;
    const part = await retried(
      cu,
      log,
      `log read from ${from}`,
      8,
      async (t) => {
        const r = await cu.ok(
          cmd,
          reqLogRead(from, overUsb(cu) ? USB_LOG_PAGE : undefined),
          t,
        );
        const p = parseLogReadReply(r.data);
        if (!p) throw new Error(`got a ${r.data.length}-byte reply`);
        // A reply that came after its timeout answers the next request instead.
        if (p.offset !== from) throw new Error(`got the piece at ${p.offset}`);
        return p;
      },
    );
    if (!part.bytes.length) break;
    parts.push(part.bytes);
    have += part.bytes.length;
    if (have >= part.end) break;
  }
  const stream = new Uint8Array(have);
  let at = 0;
  for (const b of parts) {
    stream.set(b, at);
    at += b.length;
  }
  return stream;
}
