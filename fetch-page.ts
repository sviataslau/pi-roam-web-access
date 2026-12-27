// A public web page read from this machine as text. Only public addresses are reached: the tool runs on the Pi's
// machine for any session's agents, so a page on this machine or its private networks is refused, at every redirect.
// A page that refuses the fetch or gives no text without scripts is read through Jina's reader instead, when asked.

import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import { htmlToText } from "./html-text.ts";

const FETCH_TIMEOUT_MS = 30_000;
const MAX_REDIRECTS = 5;
const MAX_BYTES = 5 * 1024 * 1024;
const THIN_PAGE_CHARS = 200;
const JINA_READER = "https://r.jina.ai/";
const USER_AGENT =
	"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

const PRIVATE = new BlockList();
for (const [net, bits] of [
	["0.0.0.0", 8],
	["10.0.0.0", 8],
	["100.64.0.0", 10],
	["127.0.0.0", 8],
	["169.254.0.0", 16],
	["172.16.0.0", 12],
	["192.168.0.0", 16],
	["224.0.0.0", 3],
] as const)
	PRIVATE.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [
	["::", 127],
	["fc00::", 7],
	["fe80::", 10],
	["ff00::", 8],
] as const)
	PRIVATE.addSubnet(net, bits, "ipv6");

/** How a page is read: straight from its site, through Jina's reader, or the reader only where the site fails. */
export type Reader = "auto" | "direct" | "jina";

/** A page as read: where it came from, how, and its whole text. */
export type Page = { url: string; finalUrl: string; via: "direct" | "jina"; contentType: string; title: string; text: string };

/** The page at `url`, read as `reader` says. */
export async function fetchPage(url: string, reader: Reader): Promise<Page> {
	const target = publicUrl(url);
	if (reader === "jina") return viaJina(target);
	try {
		const page = await direct(target);
		if (reader === "direct" || page.text.length >= THIN_PAGE_CHARS) return page;
		const read = await viaJina(target).catch(() => undefined);
		return read !== undefined && read.text.length > page.text.length ? read : page;
	} catch (error) {
		if (reader === "direct" || error instanceof Refused) throw error;
		return viaJina(target).catch(() => {
			throw error;
		});
	}
}

/** A fetch this tool never makes, whatever the reader. */
class Refused extends Error {}

function publicUrl(url: string): URL {
	let parsed: URL;
	try {
		parsed = new URL(url);
	} catch {
		throw new Refused(`web: not a URL: ${url}`);
	}
	if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Refused("web: only http and https pages");
	if (parsed.username !== "" || parsed.password !== "") throw new Refused("web: a URL with credentials is refused");
	return parsed;
}

async function requirePublicHost(url: URL): Promise<void> {
	const host = url.hostname.replace(/^\[|\]$/g, "");
	const addresses = isIP(host) !== 0 ? [host] : (await lookup(host, { all: true })).map((found) => found.address);
	for (const address of addresses) {
		const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1];
		const checked = mapped ?? address;
		if (PRIVATE.check(checked, isIP(checked) === 6 ? "ipv6" : "ipv4"))
			throw new Refused(`web: ${url.hostname} is on this machine or a private network; only public pages are read`);
	}
}

async function direct(start: URL): Promise<Page> {
	let url = start;
	for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
		await requirePublicHost(url);
		const response = await fetch(url, {
			redirect: "manual",
			headers: { "User-Agent": USER_AGENT, Accept: "text/html,application/xhtml+xml,text/plain,application/json;q=0.9,*/*;q=0.5" },
			signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
		});
		const location = response.headers.get("location");
		if (response.status >= 300 && response.status < 400 && location !== null) {
			await response.body?.cancel();
			url = publicUrl(new URL(location, url).href);
			continue;
		}
		if (!response.ok) {
			await response.body?.cancel();
			throw new Error(`web: ${url.host} answered ${response.status}`);
		}
		const contentType = (response.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
		const textual = contentType === "" || contentType.startsWith("text/") || /(json|xml|javascript)/.test(contentType);
		if (!textual) {
			await response.body?.cancel();
			throw new Error(`web: ${url.href} is ${contentType}, not text`);
		}
		const raw = await limitedText(response);
		const html = contentType === "" ? /<html|<body|<!doctype html/i.test(raw) : /html/.test(contentType);
		const page = html ? htmlToText(raw, url.href) : { title: "", text: raw };
		return { url: start.href, finalUrl: url.href, via: "direct", contentType: contentType || "text/plain", ...page };
	}
	throw new Error(`web: more than ${MAX_REDIRECTS} redirects from ${start.href}`);
}

async function viaJina(target: URL): Promise<Page> {
	await requirePublicHost(target);
	const response = await fetch(`${JINA_READER}${target.href}`, {
		headers: { Accept: "text/plain", "X-Return-Format": "markdown" },
		signal: AbortSignal.timeout(FETCH_TIMEOUT_MS * 2),
	});
	if (!response.ok) {
		await response.body?.cancel();
		throw new Error(`web: Jina's reader answered ${response.status} for ${target.href}`);
	}
	const raw = await limitedText(response);
	const title = /^Title: (.*)$/m.exec(raw.slice(0, 2000))?.[1]?.trim() ?? "";
	const contentAt = raw.indexOf("Markdown Content:");
	const text = (contentAt < 0 ? raw : raw.slice(contentAt + "Markdown Content:".length)).trim();
	return { url: target.href, finalUrl: target.href, via: "jina", contentType: "text/markdown", title, text };
}

/** The response's text, refused past `MAX_BYTES`. */
async function limitedText(response: Response): Promise<string> {
	const chunks: Uint8Array[] = [];
	let size = 0;
	for await (const chunk of response.body ?? []) {
		size += chunk.byteLength;
		if (size > MAX_BYTES) throw new Error(`web: the page is larger than ${MAX_BYTES / 1024 / 1024} MB`);
		chunks.push(chunk);
	}
	return new TextDecoder().decode(Buffer.concat(chunks));
}
