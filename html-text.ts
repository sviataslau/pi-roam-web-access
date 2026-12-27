// HTML as Markdown-like text for a model to read: the main content where the page marks one, headings, links, lists
// and code kept, everything else dropped. A page's own structure decides the result; no script runs.

const ENTITIES: Record<string, string> = {
	amp: "&",
	lt: "<",
	gt: ">",
	quot: '"',
	apos: "'",
	nbsp: " ",
	mdash: "—",
	ndash: "–",
	hellip: "…",
	rsquo: "’",
	lsquo: "‘",
	rdquo: "”",
	ldquo: "“",
	copy: "©",
};

const DROPPED = ["script", "style", "noscript", "svg", "template", "iframe", "nav", "footer", "aside", "form"];

/** What a page gives a reader: its title and its text. */
export type PageText = { title: string; text: string };

/** `html` as text, links resolved against `base`. */
export function htmlToText(html: string, base: string): PageText {
	const title = decode(strip(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "")).trim();
	let body = html.replace(/<!--[\s\S]*?-->/g, "");
	for (const tag of DROPPED) body = body.replace(new RegExp(`<${tag}\\b[\\s\\S]*?</${tag}\\s*>`, "gi"), " ");
	body = mainPart(body);

	const kept: string[] = [];
	const keep = (text: string) => `\u0000${kept.push(text) - 1}\u0000`;
	body = body.replace(/<pre\b[^>]*>([\s\S]*?)<\/pre\s*>/gi, (_all, code: string) =>
		keep(`\n\n\`\`\`\n${decode(strip(code.replace(/<br\s*\/?>/gi, "\n"))).replace(/^\n+|\s+$/g, "")}\n\`\`\`\n\n`),
	);
	body = body.replace(/<code\b[^>]*>([\s\S]*?)<\/code\s*>/gi, (_all, code: string) => `\`${strip(code)}\``);
	body = body.replace(
		/<a\b[^>]*?href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a\s*>/gi,
		(_all, double: string | undefined, single: string | undefined, bare: string | undefined, label: string) => {
			const text = strip(label).replace(/\s+/g, " ").trim();
			const target = resolve(decode(double ?? single ?? bare ?? ""), base);
			if (text === "") return "";
			return target === undefined ? text : `[${text}](${target})`;
		},
	);
	body = body.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1\s*>/gi, (_all, level: string, text: string) => {
		return `\n\n${"#".repeat(Number(level))} ${strip(text).replace(/\s+/g, " ").trim()}\n\n`;
	});
	body = body.replace(/<li\b[^>]*>/gi, "\n- ");
	body = body.replace(/<\/(td|th)\s*>/gi, " | ");
	body = body.replace(/<br\s*\/?>/gi, "\n");
	body = body.replace(/<\/?(p|div|section|article|main|header|ul|ol|table|tr|blockquote|figure|dl|dt|dd|hr)\b[^>]*>/gi, "\n\n");
	body = decode(strip(body));
	body = body
		.split("\n")
		.map((line) => line.replace(/[ \t\f\v\r]+/g, " ").trim())
		.join("\n")
		.replace(/\n{3,}/g, "\n\n");
	body = body.replace(/\u0000(\d+)\u0000/g, (_all, index: string) => kept[Number(index)] ?? "");
	return { title, text: body.replace(/\n{3,}/g, "\n\n").trim() };
}

/** The page's `<main>` or its longest `<article>` when that holds most of what a reader wants; else its body. */
function mainPart(html: string): string {
	const body = /<body\b[^>]*>([\s\S]*)<\/body\s*>/i.exec(html)?.[1] ?? html;
	const main = /<main\b[^>]*>([\s\S]*)<\/main\s*>/i.exec(body)?.[1];
	const articles = [...body.matchAll(/<article\b[^>]*>([\s\S]*?)<\/article\s*>/gi)].map((match) => match[1] ?? "");
	const article = articles.sort((a, b) => b.length - a.length)[0];
	const picked = main ?? article;
	return picked !== undefined && strip(picked).trim().length > 500 ? picked : body;
}

function strip(html: string): string {
	return html.replace(/<[^>]+>/g, "");
}

function decode(text: string): string {
	return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, name: string) => {
		if (name.startsWith("#")) {
			const code = name[1] === "x" || name[1] === "X" ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
			return Number.isInteger(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
		}
		return ENTITIES[name.toLowerCase()] ?? all;
	});
}

function resolve(href: string, base: string): string | undefined {
	if (href === "" || href.startsWith("#") || /^(javascript|mailto|tel|data):/i.test(href)) return undefined;
	try {
		return new URL(href, base).href;
	} catch {
		return undefined;
	}
}
