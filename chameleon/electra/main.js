// The Electra page (index.html): flashes the build of the Electra fixes, or stock to go back. The page's text is
// static; this only wires the flash buttons, the same way the tester page does.

import { bindFlashButtons, buildText } from "../common/flash-ui.js";
import { addLinkChoice, CU_NEEDS, CU_PREPARE } from "../common/session.js";
import { $, log, showFooter } from "../../common/page.js";

$("flashprep").textContent =
  `${CU_PREPARE} The browser asks you to pick the CU when you flash.`;
$("flashneeds").textContent = CU_NEEDS;
addLinkChoice($("linkat"));

// The build: test/electra-744a109d on mfcarroll/ChameleonUltra, its version string and commit time in UTC.
const BUILD = {
  version: "v2.3.0-183-g744a109",
  time: "2027-01-02T20:28:12Z",
};

showFooter();
bindFlashButtons({
  firmware: {
    test: {
      zip: "firmware/electra-744a109d-ultra-dfu-app.zip",
      name: `the Electra test firmware ${BUILD.version}`,
      label: `Flash the Electra test firmware (${buildText(BUILD)})`,
    },
    stock: {
      zip: "../common/firmware/stock-v2.3.0-ultra-dfu-app.zip",
      name: "stock v2.3.0",
    },
  },
  port: () => null,
  release: async () => {},
  done: (f) => log(`flashed ${f.name}`),
});
$("flashTest").classList.add("primary"); // flashing is what this page is for
