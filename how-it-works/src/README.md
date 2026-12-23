# Diagram sources

Each JSON file here is the source of one page in [`how-it-works/`](https://kodama.house/how-it-works/). `pages.json` holds the order, titles and descriptions. The HTML pages and `previews/` are generated, so edit the JSON and rebuild:

```bash
node how-it-works/src/build.mjs            # all pages
node how-it-works/src/build.mjs guardrails # one page
```

You need git, Node 20 or newer, and Chrome. The script fetches [archify](https://github.com/tt-a1i/archify) v3.4.0 (Apache-2.0) at a fixed commit into `~/.cache/kodama-archify`, builds each page, and stops if archify's own checks fail. It then adds the site's title, description and icon.

`index.html` is written by hand. When you add a diagram, add a card there and an entry in `sitemap.xml`.

The site is public. Keep secrets, project ids, internal host names, prompt wording and guardrail limits out of these files.
