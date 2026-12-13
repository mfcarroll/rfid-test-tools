# Test my open Chameleon Ultra pull requests

One test firmware with my open ChameleonUltra pull requests, on the current upstream `main`, and a list of what to
test for each, in priority order. Each item links to its pull request, where testers report. The page flashes the
Ultra build, or stock v2.3.0 to go back.

Live at https://mfcarroll.github.io/rfid-test-tools/chameleon/testers/ (Chrome or Edge on a computer, over USB or Bluetooth, or the Bluefy app on an iPhone, over Bluetooth).

## The build

[`test/all-open-prs-2026-12-13`](https://github.com/mfcarroll/ChameleonUltra/tree/test/all-open-prs-2026-12-13)
`096c6117` (`v2.3.0-104-g096c611`): upstream `main` `05f62948` and one merge commit per pull request, with conflicts
in `CHANGELOG.md` and two neighbouring-line conflicts kept from both sides. #509 and #578 are left out, because each
needs new code to work with #502.

The release [`fw-all-open-prs-096c6117`](https://github.com/mfcarroll/rfid-test-tools/releases/tag/fw-all-open-prs-096c6117)
holds the same build and one build per pull request (upstream `main` plus that pull request alone), for the Ultra and
the Lite, so a tester can tell which pull request a fault comes from.

## Files

| file                    |                                                  |
| ----------------------- | ------------------------------------------------ |
| `index.html`, `main.js` | the page                                         |
| `firmware/`             | the test firmware for the Ultra and for the Lite |
