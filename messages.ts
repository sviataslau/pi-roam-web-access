// The web access plugin's texts people see: its tools kind's Settings.

import { webPlugin } from "./plugin.ts";

/** The web access plugin's texts, by key. */
export const messages = webPlugin.messages({
	en: {
		kindTitle: "Web access",
		toolsNote: "Agents can search the web and read pages. Queries go to Exa; pages are fetched from this Pi's machine.",
		toolsHidden: "Disabled here: agents here and below get no web tools.",
		toolSearch: "Search the web",
		toolFetch: "Read web pages",
	},
});
