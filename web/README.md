# OpenAKP Homepage

The public face of OpenAKP — a premium, **zero-build** static site
(`index.html` + `styles.css` + `app.js`). No framework, no toolchain; it runs
anywhere static files can be served.

## Run

```bash
npm run web                 # serves the site on http://localhost:5173
npm run registry            # (optional, in another terminal) → live search results
```

Open <http://localhost:5173>.

## Every number is real

There are **no fabricated statistics** on this page. All figures come from the
reference registry's `/v0/stats` and `/v0/verifications` endpoints:

- **Stats grid** — real counts of knowledge/skills/workflows/capabilities/
  relationships and verification runs, fetched live and counted up on load.
- **Verification feed** — real verification records (subject, outcome, pass rate,
  run count) from `/v0/verifications`.
- **Live registry badge** — on load the page probes the registry (`:8787`/
  `:8799`); when found it flips to "registry live".
- **Working search** — queries `/v0/search` and renders structured objects with
  composite quality bars.
- **Live skills gallery** — fetches `/v0/skills` and shows each skill's goal,
  step count, and tools.
- **Ecosystem filters** — filter search by source (npm, PyPI, crates, Go,
  RubyGems, composer, NuGet, maven, brew, cli skills) via tag chips.
- **Dedicated object page** — click any skill, search result, or graph node to
  open a full **page** (not a modal) for that object:
  - skills → goal + numbered steps with copy-able commands + validation + env;
  - capabilities → install command, operations, and `depends_on` / `used by`;
  - knowledge → **full Markdown** rendering of the content;
  - workflows → stages with dependencies;
  - plus quality scores and an **interactive knowledge-graph panel** (canvas):
    the object at the centre, its neighbours around it, click a node to navigate.
  Resolved live via `/v0/objects/{akid}` + `/v0/graph/{akid}`, and
  **deep-linkable** — the URL carries `#akp:...`, so any object is shareable.

When the registry is **offline**, the page falls back to the repository's *actual
current* figures (the workspace counts and the real example verification record),
clearly labelled "registry offline" — never inflated placeholders.

This is the homepage embodying the thesis: agents (and here, the page itself)
consume **structured OpenAKP objects**, not scraped HTML.

## Design

Dark, institutional-but-futuristic; system font stack with a monospace accent;
a blue→violet→teal gradient as the single accent system. Sections: hero,
live stats, the object model, the discovery problem (before/after), live
registry search, how-it-works flow, verification feed, roadmap, foundation CTA.

## Notes

The hero JSON snippet shows the real `openakp.org` discovery manifest (small,
honest counts). A production build would migrate this to Next.js (per the vision)
with SSR and the registry as its data source; the static version keeps the
reference repo buildless and instantly runnable.
