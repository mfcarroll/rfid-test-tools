# RFID test tools

Tools for testing RFID devices in the browser (Chrome or Edge, over USB), with command-line versions. The Chameleon
pages also connect and flash over Bluetooth, in Chrome or Edge on a computer and in the Bluefy app on an iPhone.
Chrome on Android should work too, but hasn't been tried. Each tool has
its own folder and README.

Pages: https://mfcarroll.github.io/rfid-test-tools/

## Chameleon Ultra

| tool                                               | what it does                                                                                                                                                                                                                                                                      | firmware                                                                                                                                                                          |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`chameleon/daily/`](chameleon/daily/)             | the firmware I run day to day: upstream plus open fixes and features, with the list of what it adds and links to their PRs; flashes it, or stock to go back                                                                                                                       | [`daily`](https://github.com/mfcarroll/ChameleonUltra/tree/daily), updated with each published build                                                                              |
| [`chameleon/testers/`](chameleon/testers/)         | one firmware with all my open pull requests, and what to test for each, in priority order; flashes it, or stock to go back, and links one build per pull request                                                                                                                  | [`test/all-open-prs-3c06f235`](https://github.com/mfcarroll/ChameleonUltra/tree/test/all-open-prs-3c06f235)                                                                       |
| [`chameleon/electra/`](chameleon/electra/)         | the EM410x Electra fixes in one firmware, #572, #622 and #623 on upstream `main`, and what to test with a real Electra tag; flashes it, or stock to go back                                                                                                                       | [`test/electra-744a109d`](https://github.com/mfcarroll/ChameleonUltra/tree/test/electra-744a109d)                                                                                 |
| [`chameleon/crystal/`](chameleon/crystal/)         | how fast or slow the 32 MHz crystal runs, measured against internet time                                                                                                                                                                                                          | stock v2.3.0 + command 3125 ([`feat/hfxo-count`](https://github.com/mfcarroll/ChameleonUltra/tree/feat/hfxo-count))                                                               |
| [`chameleon/search/`](chameleon/search/)           | finds out what kind of card or fob you have: every LF read the CU has, the raw signal's modulation, bit rate and frame, read-only chip checks (T55xx, EM4x05, Hitag 2) and an ISO 14443-A scan; the report splits into what's safe to share and what isn't                        | upstream `main` + long captures, chip checks, PRs #489 and #509 ([`lf-search`](https://github.com/mfcarroll/ChameleonUltra/tree/lf-search))                                       |
| [`chameleon/selftrim/`](chameleon/selftrim/)       | (experimental) emulates HID Prox, Paradox and ioProx cards matched to a reader's clock; put the same card in slots with and without the various experimental modes, and see which ones a reader accepts                                                                           | Paradox PR #489 + self-trim research ([`exp/fsk-selftrim-489`](https://github.com/mfcarroll/ChameleonUltra/tree/exp/fsk-selftrim-489))                                            |
| [`chameleon/quicktrim/`](chameleon/quicktrim/)     | (experimental) emulates HID Prox and Paradox with the CU driving its coil at the reader's clock, learned in its first few fields, from the start of every field or pulse; put the same card in slots with and without the drive and the trim, and see which ones a reader accepts | `feat/lf-fsk-quicktrim` + PR 489's Paradox (`test/paradox-quicktrim`)                                                                                                             |
| [`chameleon/auto/`](chameleon/auto/)               | (experimental) emulates HID Prox in turns, the CU driving its antenna at the reader's clock and stock's load switching; compares that with the drive alone, for one mode that reads at every reader, and records each try                                                         | auto on the thin LF codecs ([`exp/lf-thin-fsk-printer-test-3`](https://github.com/mfcarroll/ChameleonUltra/tree/exp/lf-thin-fsk-printer-test-3))                                  |
| [`chameleon/field/`](chameleon/field/)             | (experimental) measures a reader's field instead of emulating: the LF carrier's frequency, gaps that show the reader sends commands, and ISO 14443-A polls on HF; logs through sleep and reports when reconnected                                                                 | `lf-search` + field measurement ([`exp/field-measure`](https://github.com/mfcarroll/ChameleonUltra/tree/exp/field-measure))                                                       |
| [`chameleon/interactive/`](chameleon/interactive/) | (experimental) emulates an interactive LF tag that answers a reader's commands, not just a card number; the first is Hitag 2 in password mode, with a test tag and a report of whether a reader engaged and how far it got                                                        | interactive LF engine + Hitag 2 ([`exp/lf-hitag-modes`](https://github.com/mfcarroll/ChameleonUltra/tree/exp/lf-hitag-modes))                                                     |
| [`chameleon/indala/`](chameleon/indala/)           | times Indala reads on the CU, and a Flipper Zero reading the CU's Indala emulation, to compare firmwares without moving anything                                                                                                                                                  | [PR #509](https://github.com/RfidResearchGroup/ChameleonUltra/pull/509) (`feat/lf-indala`); flashes stock or a file of your own too                                               |
| [`chameleon/fsk2a-loop/`](chameleon/fsk2a-loop/)   | (experimental) emulates a T5577 tag whose FSK2a RF/50 loop is a run of zeros, a run of ones and up to 96 data bits, such as a 7-block tag with an empty last block; takes the data bits or the tag's blocks                                                                       | `exp/phase-learn`, newer than the auto page's firmware, + the loop's tag type ([`exp/fsk2a-loop-drives`](https://github.com/mfcarroll/ChameleonUltra/tree/exp/fsk2a-loop-drives)) |

Each tool needs its own test firmware, available to flash on the page, with stock v2.3.0 for flashing back. The
firmware is built from branches of [mfcarroll/ChameleonUltra](https://github.com/mfcarroll/ChameleonUltra), and each
build also has a release here, tagged `fw-<branch>-<commit>`. The pages flash with
[chameleon-ultra.js](https://github.com/taichunmin/chameleon-ultra.js) (MIT), loaded from jsDelivr.

A CU with [PhreakByte's bootloader](https://github.com/nieldk/ChameleonUltra) flashes from these pages the same way,
over USB or Bluetooth. A tester has flashed one over Bluetooth, but nobody has tried USB yet. Stock v2.3.0 puts back
the stock firmware and leaves PhreakByte's bootloader in place.

## Versions

Each page's footer gives the page's version, such as "Page 142 (55f9bc7, 2026-11-20 17:05 UTC)": the commit's number
on `main`, its hash, and its commit time in UTC. A higher number is a newer page.

A Chameleon Ultra firmware version such as `v2.3.0-72-gf559dee` counts the commits since v2.3.0 on the branch the
build came from (72 here). The count orders builds of one branch only. The daily firmware, `v2.3.0-154-g63d5027`,
comes from another branch, and 154 doesn't make it newer than 72. The pages give each build's commit time in UTC
beside its version, as in `v2.3.0-72-gf559dee (2026-11-20 07:31 UTC)`. A later time is a newer build, but a build
from another branch can still lack a change. When you connect, the Hitag 2 modes, self-trim, pulse and Indala pages
say whether the CU runs the page's own test build. If it doesn't, flash that build from the page.

## Flipper Zero

| tool                                   | what it does                                                                                                                                         | app                                                                     |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| [`flipper/crystal/`](flipper/crystal/) | measures the 32 MHz crystal against internet time and saves the correction in the RFID detector app, allowing exact LF reader frequency measurements | RFID detector 1.5 or later (the page can install it on OFW or Momentum) |

## Proxmark3

| tool                                       | what it does                                                                                                               | firmware                                                                                                                                        |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| [`proxmark3/crystal/`](proxmark3/crystal/) | how fast or slow the 16 MHz crystal runs, measured against internet time; the 125 kHz LF carrier is off by the same amount | Iceman master + `CMD_HW_TICKS` ([`feat/hw-ticks`](https://github.com/mfcarroll/proxmark3/tree/feat/hw-ticks)), flashed with your own pm3 client |

`common/` holds what every page shares: the stylesheet, page helpers, and the crystal measurement and its fits.
`timeserver/` is the Cloudflare Worker behind `time.mfc.cx`, the pages' second time server.

## Publishing

GitHub Actions publishes `main` to the site with [`.github/workflows/pages.yml`](.github/workflows/pages.yml). It
needs Settings > Pages > Source set to GitHub Actions. The workflow runs `python3 stamp_versions.py --page-version`,
which writes the commit's number, hash and time into `common/version.js` for the pages' footer. A commit can't hold
its own hash, so only the published copy has them. The copy in git stays `null`, and `--check` fails if it isn't.

After changing a page or a script, run `python3 stamp_versions.py` before pushing. It stamps each page's
modules and stylesheet with a hash of their contents, so a browser never pairs a new page with old cached files.
`python3 stamp_versions.py --check` reports any page that is out of date.

## Building firmware here

[`.github/workflows/cu-firmware.yml`](.github/workflows/cu-firmware.yml) builds a Chameleon Ultra application DFU
package from any branch, tag or commit of the fork, with that commit's own `firmware/Dockerfile` and
`firmware/build.sh`, as the fork's CI does. It's for builds away from the usual build machine; the fork keeps its own
Actions off. Start it from Actions > CU firmware > Run workflow, or push a branch `cu-build/<anything>` made from
`main` with a `cu-build.txt` holding `ref=<branch or commit>` and optionally `name=<start of the zip's name>`. The
zip and a note of its commit, version and sha256 land in `ultra/` on the `cu-builds` branch. Copy the zip from there
into a page's `firmware/` folder.

## Checks

`npm install` once, then `npm test` runs every tool's selftest, type-checks the pages' modules from their JSDoc
comments (`jsconfig.json`; `chameleon/search/` is left out for now) and runs `stamp_versions.py --check`. The site
needs no build beyond the version stamp: the browser loads the same files. `npm run format` runs Prettier.

The field and interactive pages' selftests also run the page itself against a stand-in CU
(`chameleon/common/replay.mjs`). The replies in their `testdata/replies.json` come from the firmware: from a CU for the
field page, and from the firmware's own log code for the interactive page (`make_replies.c`). If a page moves to a
firmware with a different reply, make its `replies.json` again from that firmware.

GPL-3.0.
