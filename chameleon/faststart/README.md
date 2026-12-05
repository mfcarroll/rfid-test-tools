# Chameleon Ultra self-trim fast start (experimental)

A test build for making self-trim start like a card. Self-trim normally starts every field with about 0.3 s of plain
tone while it measures the reader's phase, even when the slot already knows the reader. With **emulate first**, a slot
that knows the reader plays the card from the moment the field appears. With **quick learn**, a slot learns the
reader's frequency (not its phase) in two 41 ms measurements, the pulse test's, instead. The build also has the pulse
test's fast start. A copy of the [self-trim page](../selftrim/) with this build's firmware and its extra mode flags.

Live at https://mfcarroll.github.io/rfid-test-tools/chameleon/faststart/ (Chrome or Edge on a computer, over USB or
Bluetooth, or the Bluefy app on an iPhone, over Bluetooth).

## Firmware

- `firmware/fsk-selftrim-watch-faststart-5a4ced87-ultra-dfu-app.zip`: built from
  [`test/fsk-selftrim-watch-faststart`](https://github.com/mfcarroll/ChameleonUltra/tree/test/fsk-selftrim-watch-faststart),
  commit `5a4ced87`, by this repo's [CU firmware workflow](../../.github/workflows/cu-firmware.yml) (run 47574861730).
  Reports `v2.3.0-47-g5a4ced8` (2026-12-05 22:05 UTC), sha256 `b00cde28…`. It is the self-trim visit build
  `792f35c6` (`exp/fsk-selftrim-489` `ec46f01a` with the field watch) plus three flags. It replaces `254ea33b`, which
  is the same without quick learn.
- `../common/firmware/stock-v2.3.0-ultra-dfu-app.zip`: the official v2.3.0 application package, for flashing back.

Flashing keeps slots, saved cards and modes, and clears what self-trim learned.

## The modes

A mode is stock, new drive only or self-trim (see the self-trim page), plus five flags:

- **exact bits** (`0x04`): HID Prox and Paradox bits at exactly 50 carrier cycles on average.
- **no watch** (`0x08`): pause to check the field between bursts, as stock firmware does, instead of watching the field
  while playing.
- **fast start** (`0x10`): the field's first frame starts about 2.1 ms after the field appears, as a T5577's does,
  instead of about 0.1 ms. And the burst watchdog holds off while self-trim measures. It does not shorten
  self-trim's measurement.
- **emulate first** (`0x20`, self-trim only): a slot that remembers the reader (for this card type) plays the card at
  its learned trim from the field's start, with no phase measurement, no phase alignment and no 2 s re-measures in that
  field, as the pulse test's learned-trim slots do. It pauses for 20 ms every 2 s to check that the field is still
  there. A slot still measures the first time it meets a reader, and in the field after any presentation held 2 s or
  more (probably not reading, maybe another reader).
- **quick learn** (`0x40`, self-trim only): emulate first without mode 9's phase measurement at all. A field the slot
  must learn in is measured before it is played: LF_MOD held on, 41 ms at 100 kHz, the carrier fitted (the pulse
  test's learned trim), about 45 ms each. Two results within 11.4 ppm learn the reader; after four without, the field
  plays on the best guess. Every field then plays at that trim, as emulate first's do. Command 3130 reports what each
  slot learned (`0xC1` clears it, as 3120's clear does).

The recommended plan, all self-trim + exact bits: slot 1 quick learn with fast start, slot 2 emulate first with fast
start (the door's winner, the comparison), slot 3 quick learn alone, slot 4 plain self-trim. If the card is already in
the slots, set each slot's mode from Results instead: that changes no card. A slot's nickname doesn't follow a mode
changed there.
