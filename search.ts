// Web search through Exa. With an API key (`exa-key.ts`) it asks Exa's API; without one, Exa's public MCP endpoint,
// which needs no key, is rate limited, and answers one text block of results, parsed here into rows.

import { exaApiKey } from "./exa-key.ts";

const EXA_API_URL = "https://api.exa.ai/search";
const EXA_MCP_URL = "https://mcp.exa.ai/mcp";
const EXA_TOOL = "web_search_exa";
const SEARCH_TIMEOUT_MS = 30_000;

/** One search result: its page, and the excerpt Exa picked for the query. */
export type SearchResult = { title: string; url: string; published?: string; text: string };

/** Which of Exa's endpoints answered: its API with the owner's key, or the public one. */
export type SearchVia = "exa-api" | "exa-public";

type RpcAnswer = {
	result?: { content?: { type: string; text?: string }[]; isError?: boolean };
	error?: { code?: number; message?: string };
};

type ApiAnswer = {
	results?: { title?: string | null; url?: string; publishedDate?: string | null; highlights?: string[]; text?: string }[];
};

/** The results of `query`, at most `count`, and the endpoint that gave them. */
export async function searchExa(
	query: string,
	count: number,
	domains: readonly string[] = [],
): Promise<{ via: SearchVia; results: SearchResult[] }> {
	const key = await exaApiKey();
	if (key !== undefined) return { via: "exa-api", results: await searchWithKey(query, count, domains, key) };
	return { via: "exa-public", results: await searchPublic(publicQuery(query, domains), count) };
}

async function searchWithKey(
	query: string,
	count: number,
	domains: readonly string[],
	key: string,
): Promise<SearchResult[]> {
	const response = await fetch(EXA_API_URL, {
		method: "POST",
		headers: { "Content-Type": "application/json", "x-api-key": key },
		body: JSON.stringify({
			query,
			numResults: count,
			contents: { highlights: true },
			...(domains.length === 0 ? {} : { includeDomains: domains }),
		}),
		signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
	});
	const body = await response.text();
	if (response.status === 401 || response.status === 403) throw new Error("web: Exa refused the API key");
	if (!response.ok) throw new Error(`web: Exa answered ${response.status}: ${body.slice(0, 300)}`);
	return apiResults(JSON.parse(body) as ApiAnswer).slice(0, count);
}

/** The API's answer as rows: a result's highlights are its excerpt, its text where it has none. */
export function apiResults(answer: ApiAnswer): SearchResult[] {
	const results: SearchResult[] = [];
	for (const result of answer.results ?? []) {
		if (result.url === undefined) continue;
		const excerpt = (result.highlights ?? []).join("\n\n...\n\n") || (result.text ?? "");
		results.push({
			title: result.title || result.url,
			url: result.url,
			...(result.publishedDate ? { published: result.publishedDate } : {}),
			text: excerpt.trim(),
		});
	}
	return results;
}

/** The public endpoint takes no domain filter: the domains go into the query, as a search engine reads them. */
export function publicQuery(query: string, domains: readonly string[]): string {
	if (domains.length === 0) return query;
	return `${query} ${domains.map((domain) => `site:${domain}`).join(" OR ")}`;
}

async function searchPublic(query: string, count: number): Promise<SearchResult[]> {
	const response = await fetch(`${EXA_MCP_URL}?tools=${EXA_TOOL}`, {
		method: "POST",
		headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
		body: JSON.stringify({
			jsonrpc: "2.0",
			id: 1,
			method: "tools/call",
			params: { name: EXA_TOOL, arguments: { query, numResults: count } },
		}),
		signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
	});
	const body = await response.text();
	if (response.status === 429) throw new Error("web: Exa's free search is rate limited now; try again in a minute, or give the plugin an Exa API key (README)");
	if (!response.ok) throw new Error(`web: Exa answered ${response.status}: ${body.slice(0, 300)}`);
	const answer = rpcAnswer(body);
	if (answer === undefined) throw new Error("web: Exa answered nothing readable");
	if (answer.error !== undefined) throw new Error(`web: Exa refused the search: ${answer.error.message ?? "no reason"}`);
	const text = (answer.result?.content ?? []).map((block) => block.text ?? "").join("\n");
	if (answer.result?.isError === true) throw new Error(`web: Exa failed the search: ${text.slice(0, 300)}`);
	return parseResults(text).slice(0, count);
}

/** The JSON-RPC answer in `body`: an event stream's first data line holding one, or the body itself. */
function rpcAnswer(body: string): RpcAnswer | undefined {
	const candidates = body
		.split("\n")
		.filter((line) => line.startsWith("data:"))
		.map((line) => line.slice(5).trim());
	for (const candidate of [...candidates, body]) {
		try {
			const parsed = JSON.parse(candidate) as RpcAnswer;
			if (parsed.result !== undefined || parsed.error !== undefined) return parsed;
		} catch {}
	}
	return undefined;
}

/** Exa's text block as rows: each result starts with `Title:`, then `URL:`, optional fields, and its excerpt. */
export function parseResults(text: string): SearchResult[] {
	const results: SearchResult[] = [];
	for (const block of text.split(/\n(?=Title: )/)) {
		const url = /^URL: (\S+)/m.exec(block)?.[1];
		if (url === undefined) continue;
		const title = /^Title: (.*)$/m.exec(block)?.[1]?.trim() ?? url;
		const published = /^Published(?: Date)?: (.*)$/m.exec(block)?.[1]?.trim();
		const excerptAt = block.search(/^(Highlights|Text|Summary):/m);
		const excerpt = excerptAt < 0 ? "" : block.slice(excerptAt).replace(/^(Highlights|Text|Summary):\s*/, "");
		results.push({
			title,
			url,
			...(published === undefined || published === "N/A" ? {} : { published }),
			text: excerpt.trim(),
		});
	}
	return results;
}
