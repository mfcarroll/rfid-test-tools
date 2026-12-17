# Test my open Chameleon Ultra pull requests

One test firmware with my open ChameleonUltra pull requests, on the current upstream `main`, and a list of what to
test for each, in priority order. Each item links to its pull request, where testers report. The page flashes the
Ultra build, or stock v2.3.0 to go back.

Live at https://mfcarroll.github.io/rfid-test-tools/chameleon/testers/ (Chrome or Edge on a computer, over USB or Bluetooth, or the Bluefy app on an iPhone, over Bluetooth).

## The build

[`test/all-open-prs-2026-12-13`](https://github.com/mfcarroll/ChameleonUltra/tree/test/all-open-prs-2026-12-13)
`f8c8edeb` (`v2.3.0-150-gf8c8ede`): upstream `main` `05f62948` and one merge commit per pull request. #509 and #578
each have one more commit after their merge, which gives their T5577 writes #502's password flag. Neither pull request
has that change yet. Whichever of each pair merges second needs it. The reader fix's merge also gives its second HID Prox decoder #578's `any_format` flag, which the fix alone doesn't set; whichever of the two merges second needs that line.

The release [`fw-all-open-prs-f8c8edeb`](https://github.com/mfcarroll/rfid-test-tools/releases/tag/fw-all-open-prs-f8c8edeb)
holds the same build and one build per pull request (upstream `main` plus that pull request alone), for the Ultra and
the Lite, so a tester can tell which pull request a fault comes from.

## Files

| file                    |                                                  |
| ----------------------- | ------------------------------------------------ |
| `index.html`, `main.js` | the page                                         |
| `firmware/`             | the test firmware for the Ultra and for the Lite |
