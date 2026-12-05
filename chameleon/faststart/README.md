# Chameleon Ultra self-trim fast start (experimental)

A test build for making self-trim start like a card. Self-trim normally starts every field with about 0.3 s of plain
tone while it measures the reader's phase, even when the slot already knows the reader. With **emulate first**, a slot
that knows the reader plays the card from the moment the field appears. The build also has the pulse test's fast
start. A copy of the [self-trim page](../selftrim/) with this build's firmware and its extra mode flags.

Live at https://mfcarroll.github.io/rfid-test-tools/chameleon/faststart/ (Chrome or Edge on a computer, over USB or
Bluetooth, or the Bluefy app on an iPhone, over Bluetooth).

## Firmware

- `firmware/fsk-selftrim-watch-faststart-254ea33b-ultra-dfu-app.zip`: built from
  [`test/fsk-selftrim-watch-faststart`](https://github.com/mfcarroll/ChameleonUltra/tree/test/fsk-selftrim-watch-faststart),
  commit `254ea33b`, by this repo's [CU firmware workflow](../../.github/workflows/cu-firmware.yml). Reports
  `v2.3.0-46-g254ea33` (2026-12-05 21:29 UTC), sha256 `14c25423…`. It is the self-trim visit build `792f35c6`
  (`exp/fsk-selftrim-489` `ec46f01a` with the field watch) plus two flags. It replaces `73f99348`, whose emulate
  first could keep playing after the reader left: an emulate-first field now checks the field every 2 s.
- `../common/firmware/stock-v2.3.0-ultra-dfu-app.zip`: the official v2.3.0 application package, for flashing back.

Flashing keeps slots, saved cards and modes, and clears what self-trim learned.

## The modes

A mode is stock, new drive only or self-trim (see the self-trim page), plus four flags:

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

The recommended plan, all self-trim + exact bits: slot 1 with emulate first, slot 2 without (the comparison), slot 3
with emulate first and fast start, slot 4 with fast start alone. If the card is already in the slots, set each slot's
mode from Results instead: that changes no card. A slot's nickname doesn't follow a mode changed there.
