import assert from "node:assert/strict";
import { it } from "node:test";
import { fetchPage } from "../fetch-page.ts";
import { htmlToText } from "../html-text.ts";
import { exaApiKey } from "../exa-key.ts";
import { apiResults, parseResults, publicQuery } from "../search.ts";

it("parses Exa's text block into rows", () => {
	const rows = parseResults(
		"Title: One\nURL: https://a.example/1\nPublished: N/A\nAuthor: N/A\nHighlights:\nfirst excerpt\n\nmore\n" +
			"Title: Two\nURL: https://b.example/2\nPublished: 2025-01-02\nHighlights:\nsecond",
	);
	assert.deepEqual(rows, [
		{ title: "One", url: "https://a.example/1", text: "first excerpt\n\nmore" },
		{ title: "Two", url: "https://b.example/2", published: "2025-01-02", text: "second" },
	]);
});

it("keeps headings, links, lists and code, and drops scripts and navigation", () => {
	const page = htmlToText(
		"<html><head><title>T &amp; U</title><script>x()</script></head><body><nav>menu</nav>" +
			'<h1>Head</h1><p>See <a href="/doc">the doc</a>.</p><ul><li>one</li><li>two</li></ul>' +
			"<pre><code>a &lt; b\n  c</code></pre></body></html>",
		"https://site.example/x/",
	);
	assert.equal(page.title, "T & U");
	assert.equal(page.text, "# Head\n\nSee [the doc](https://site.example/doc).\n\n- one\n- two\n\n```\na < b\n  c\n```");
});

it("refuses private and local addresses, whatever the reader", async () => {
	for (const url of ["http://127.0.0.1:8080/", "http://localhost/", "http://100.64.0.1/", "http://[::1]/", "file:///etc/passwd"])
		for (const reader of ["auto", "direct", "jina"] as const)
			await assert.rejects(fetchPage(url, reader), /private network|only http/, `${url} ${reader}`);
});

it("reads a link whose address has no quotes", () => {
	assert.equal(htmlToText("<body><a href=/a>A</a></body>", "https://s.example/").text, "[A](https://s.example/a)");
});

it("reads the API's results, highlights first", () => {
	assert.deepEqual(
		apiResults({
			results: [
				{ title: "One", url: "https://a.example/1", publishedDate: "2025-01-02", highlights: ["a", "b"] },
				{ title: null, url: "https://b.example/2", text: "whole text" },
			],
		}),
		[
			{ title: "One", url: "https://a.example/1", published: "2025-01-02", text: "a\n\n...\n\nb" },
			{ title: "https://b.example/2", url: "https://b.example/2", text: "whole text" },
		],
	);
});

it("takes the key from the environment, else from the config file, else none", async () => {
	const { mkdtemp, writeFile } = await import("node:fs/promises");
	const { tmpdir } = await import("node:os");
	const { join } = await import("node:path");
	const file = join(await mkdtemp(join(tmpdir(), "web-access-")), "web-access.json");
	const before = process.env.EXA_API_KEY;
	delete process.env.EXA_API_KEY;
	try {
		assert.equal(await exaApiKey(file), undefined);
		await writeFile(file, JSON.stringify({ exaApiKey: " from-file " }));
		assert.equal(await exaApiKey(file), "from-file");
		process.env.EXA_API_KEY = "from-env";
		assert.equal(await exaApiKey(file), "from-env");
	} finally {
		if (before === undefined) delete process.env.EXA_API_KEY;
		else process.env.EXA_API_KEY = before;
	}
});

it("puts a domain filter into the public endpoint's query", () => {
	assert.equal(publicQuery("acme", []), "acme");
	assert.equal(publicQuery("acme", ["reddit.com", "x.com"]), "acme site:reddit.com OR site:x.com");
});
