# Web access

Web search and page reading for the agents of a Pi, modelled on the terminal agent's `pi-web-access`.

## What it adds

- **Web access** (kind `web.access.tools`): a configuration thing with two switches, `search` and `fetch`. The plugin
  seeds one in Pi with both on, so every session has the tools unless a place hides it or overrides it.
- **Two tools** behind code mode, in the namespace `web__access__tools`:
  - `search({ query, count?, domains? })`: results from Exa, each with a title, URL, date where known and an excerpt.
  - `fetch({ url, offset?, maxChars?, reader? })`: a page as Markdown text, 30,000 characters at a time.

## Where requests go

- A search sends the query to Exa. Without a key it uses Exa's public endpoint (`mcp.exa.ai`), which is rate limited.
  With an Exa API key it uses Exa's API (`api.exa.ai`), billed to that key.
- A fetch leaves from the machine the Pi's server runs on, whichever machine the session works on.
- With `reader: "auto"` (the default), a page that refuses the fetch or has no text without scripts is read through
  Jina's reader (`r.jina.ai`), which then sees the URL. `reader: "direct"` never does that.
- Addresses on the Pi's machine or a private network (loopback, RFC 1918, Tailscale's range, link-local) are refused.

## Exa API key

Optional. Set it on the machine the Pi's server runs on, in either place:

- the variable `EXA_API_KEY` in the environment the server starts with, or
- the file `~/.config/pi/web-access.json`, readable by you alone:

  ```json
  { "exaApiKey": "..." }
  ```

The file is read at each search, so a change needs no restart. A search's answer says which endpoint gave it (`via`).

## Not included

Search providers other than Exa, PDF and video extraction, GitHub cloning, and pages behind a sign-in.

## Test

```sh
npm test
```
