// The tester page (index.html): flashes the build of all my open pull requests, or stock to go back. The page's text
// is static; this only wires the flash buttons, the same way the daily firmware page does.

import { bindFlashButtons, buildText } from "../common/flash-ui.js";
import { addLinkChoice, CU_NEEDS, CU_PREPARE } from "../common/session.js";
import { $, log, showFooter } from "../../common/page.js";

$("flashprep").textContent =
  `${CU_PREPARE} The browser asks you to pick the CU when you flash.`;
$("flashneeds").textContent = CU_NEEDS;
addLinkChoice($("linkat"));

// The build: test/all-open-prs-2026-12-13 on mfcarroll/ChameleonUltra, its version string and commit time in UTC.
const BUILD = {
  version: "v2.3.0-143-g9e44879",
  time: "2026-12-13T21:23:09Z",
};

showFooter();
bindFlashButtons({
  firmware: {
    test: {
      zip: "firmware/all-9e448794-ultra-dfu-app.zip",
      name: `the test firmware ${BUILD.version}`,
      label: `Flash the test firmware (${buildText(BUILD)})`,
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
