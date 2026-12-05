# Chameleon Ultra self-trim fast start (experimental)

A test build for one comparison at a reader: the pulse test's fast start on and off, on top of self-trim and the field
watch. A copy of the [self-trim page](../selftrim/) with this build's firmware and its extra mode flags.

Live at https://mfcarroll.github.io/rfid-test-tools/chameleon/faststart/ (Chrome or Edge on a computer, over USB or
Bluetooth, or the Bluefy app on an iPhone, over Bluetooth).

## Firmware

- `firmware/fsk-selftrim-watch-faststart-cd0341a3-ultra-dfu-app.zip`: built from
  [`test/fsk-selftrim-watch-faststart`](https://github.com/mfcarroll/ChameleonUltra/tree/test/fsk-selftrim-watch-faststart),
  commit `cd0341a3`, by this repo's [CU firmware workflow](../../.github/workflows/cu-firmware.yml). Reports
  `v2.3.0-44-gcd0341a` (2026-12-05 20:53 UTC), sha256 `a6d2a007…`. It is the self-trim visit build `792f35c6`
  (`exp/fsk-selftrim-489` `ec46f01a` with the field watch) plus one flag.
- `../common/firmware/stock-v2.3.0-ultra-dfu-app.zip`: the official v2.3.0 application package, for flashing back.

Flashing keeps slots, saved cards and modes.

## The modes

A mode is stock, new drive only or self-trim (see the self-trim page), plus three flags:

- **exact bits** (`0x04`): HID Prox and Paradox bits at exactly 50 carrier cycles on average.
- **no watch** (`0x08`): pause to check the field between bursts, as stock firmware does, instead of watching the field
  while playing.
- **fast start** (`0x10`, new): the field's first frame starts about 2.1 ms after the field appears, as a T5577's does,
  instead of about 0.1 ms. And the burst watchdog holds off while self-trim measures. It does not shorten
  self-trim's measurement: each field's first burst (about 0.4 s) is still the measurement.

The recommended plan puts self-trim + exact bits with fast start in slot 1 and without it in slot 2: the comparison.
Slot 3 is self-trim + fast start, slot 4 stock + fast start. If the card is already in the slots, set each slot's mode
from Results instead: that changes no card. A slot's nickname doesn't follow a mode changed there.
