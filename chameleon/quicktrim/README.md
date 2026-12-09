# Chameleon Ultra quick trim (experimental)

Test firmware and a page for HID Prox and Paradox emulation that drives the CU's coil (U1) at the reader's own clock.
The CU learns the reader's frequency in its first few fields, then plays the card from the start of every field. That
includes each pulse of a reader that switches its field on and off while it waits for a card. A copy of the
[fast start page](../faststart/) for this build's modes.

## Firmware

- `firmware/paradox-quicktrim-4fe085c9-ultra-dfu-app.zip`: built from
  [`test/paradox-quicktrim`](https://github.com/mfcarroll/ChameleonUltra/tree/test/paradox-quicktrim), commit
  [`4fe085c9`](https://github.com/mfcarroll/ChameleonUltra/commit/4fe085c9). Reports `v2.3.0-49-g4fe085c`
  (2026-12-08 03:32 UTC). It is
  [`feat/lf-fsk-quicktrim`](https://github.com/mfcarroll/ChameleonUltra/tree/feat/lf-fsk-quicktrim) `b10192ae` with
  [PR 489](https://github.com/RfidResearchGroup/ChameleonUltra/pull/489)'s Paradox support merged, and Paradox on the
  same FSK path as HID Prox.
- `../common/firmware/stock-v2.3.0-ultra-dfu-app.zip`: the official v2.3.0 application package, for flashing back.

Flashing keeps slots and saved cards, and clears what the slots learned. The slots' modes sit in the same flash record
as the self-trim, fast start and pulse builds' modes. A slot keeps the value another of those builds left there, and
this build reads it with its own meanings. The page sets the mode of each slot it sets up.

## The modes

A mode is stock, drive (no trim) or quick learn, plus flags:

- **stock** (`0`): LF_MOD, the load across the coil, as stock firmware.
- **drive** (`1`): U1 drives the coil, with no trim.
- **quick learn** (`2`): U1 at a trim learned from the reader. A slot that hasn't learned the reader measures it
  before playing: 40 ms of the reader's carrier, sampled at about 101 kHz, and fitted. Two results within 11.4 ppm
  learn the reader. If four results in one field don't agree, the field plays on the best guess.
- **exact bits** (`0x04`): HID Prox and Paradox bits at exactly 50 carrier cycles on average.
- **no watch** (`0x08`): bursts with a field check after each, instead of the field watch. U1 always plays two-frame
  bursts with a field check after each, so the flag changes only stock.
- **fast start** (`0x10`): the field's first frame starts about 2.1 ms after the field appears, as a T5577's does.
- **recheck** (`0x80`, quick learn only): a slot that has learned a reader measures once (20 ms) at every field's
  start and plays at the learned trim if the reader is within 50 ppm of it. Further off, one more result learns the
  new reader. A field that starts within 2 s of the end of the slot's last short field (under 300 ms) skips the
  recheck. That covers a pulsing reader's pulses and the pauses between its trains of pulses.

A slot with no mode set plays its type's default: `0xd6` (quick learn, recheck, exact bits, fast start) for HID Prox
and Paradox, stock for ioProx.

The recommended plan: slot 1 the default, slot 2 the drive with no trim (exact bits, fast start), slot 3 stock with
exact bits and fast start. Slot 1 against slot 2 shows whether the trim matters. Slot 1 against slot 3 shows whether
the drive matters. The 4-slot plan adds plain stock.

## Commands

- 3120: each slot's mode and fields seen, as on the self-trim page. `0xC1` clears the fields seen and what the slots
  learned.
- 3130 (version 2): per slot, what quick learn learned and its rechecks, and a record of the last 8 fields. Each record
  says what quick learn did, whether the field skipped the recheck, how long the field lasted and what ended it. A
  pulsing reader fills the 8 records in a few seconds, so they hold the end of the last hold. `0xC1` clears it.

The build has no event log (command 3100).

Source: [mfcarroll/ChameleonUltra `test/paradox-quicktrim`](https://github.com/mfcarroll/ChameleonUltra/tree/test/paradox-quicktrim).
