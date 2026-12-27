// The owner's Exa API key, where they keep one: the variable `EXA_API_KEY` of the server's environment, else
// `exaApiKey` in `~/.config/pi/web-access.json` on the machine the Pi's server runs on. Read at each search, so a
// change needs no restart. The key never leaves this module but in the request to Exa.

import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

/** The file holding the key, for the texts that name it. */
export const KEY_FILE = "~/.config/pi/web-access.json";

/** The key, or `undefined` where none is set. `file` is the config file's path, the default the owner's. */
export async function exaApiKey(file = join(homedir(), ".config", "pi", "web-access.json")): Promise<string | undefined> {
	const fromEnv = process.env.EXA_API_KEY?.trim();
	if (fromEnv !== undefined && fromEnv !== "") return fromEnv;
	let text: string;
	try {
		text = await readFile(file, "utf8");
	} catch {
		return undefined;
	}
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		throw new Error(`web: ${KEY_FILE} is not JSON`);
	}
	const key = (parsed as { exaApiKey?: unknown } | null)?.exaApiKey;
	return typeof key === "string" && key.trim() !== "" ? key.trim() : undefined;
}
