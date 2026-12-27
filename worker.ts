// The web access plugin on a session's worker: the web tools through the web tools thing in effect, each while its
// switch is on, in the kind's namespace `web__access__tools` with its own make, config and switch.

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { switchedTools, switchesTools } from "@earendil-works/pi-roam/v1/worker/harness";
import { WEB_SWITCHES, WebToolsKind } from "./contract.ts";
import { WEB_DESCRIPTION, WEB_INSTRUCTIONS, webTools } from "./web-tools.ts";

export default defineFacet((_host, self) => {
	switchedTools(self, WebToolsKind, webTools());
	switchesTools(self, WebToolsKind, {
		description: WEB_DESCRIPTION,
		instructions: WEB_INSTRUCTIONS,
		names: WEB_SWITCHES,
		seed: "Web access",
	});
});
