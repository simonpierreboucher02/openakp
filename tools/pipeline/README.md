# OpenAKP Ingestion Pipeline

Turns **real public registries** into validated OpenAKP objects and **real
`depends_on` relationships**, expanding the dependency graph by breadth-first
search. This is how the cold-start problem ([docs/population.md](../../docs/population.md))
is solved: launch already full of useful, interconnected, schema-valid knowledge.

**No data is fabricated.** Every object is fetched from a live source and passes
`tools/validate.mjs` before it is written. The run report states exactly what was
ingested, dropped (failed validation), and skipped (source unavailable).

## Run

```bash
npm run pipeline                       # ingest the seed config → ./content
npm run pipeline -- --max 500 --depth 3
node tools/pipeline/run.mjs --no-github --clean
```

Then serve it — the homepage and SDKs see real numbers:

```bash
npm run registry:content               # registry over ./content on :8787
npm run web                            # homepage reflects the real counts
```

## Sources

| Source | Endpoint | Produces |
|--------|----------|----------|
| **npm** | `registry.npmjs.org` + `api.npmjs.org` | Capability + real weekly downloads + `depends_on` edges |
| **PyPI** | `pypi.org/pypi/<pkg>/json` | Capability + `depends_on` edges (from `requires_dist`) |
| **Crates.io** | `crates.io/api/v1/crates/<name>` | Capability + downloads + `depends_on` edges (normal deps) |
| **Go** | `proxy.golang.org/<module>/@v/<ver>.mod` | Capability + `depends_on` edges (parsed from `go.mod`) |
| **RubyGems** | `rubygems.org/api/v1/gems/<name>.json` | Capability + downloads + `depends_on` edges (runtime deps) |
| **Maven** | `search.maven.org` + `repo1.maven.org` POM | Capability + `depends_on` edges (parsed from `pom.xml`) |
| **Homebrew** | `formulae.brew.sh/api/formula/<name>.json` | Capability (CLI tool) + `depends_on` edges |
| **Packagist** | `packagist.org/packages/<vendor>/<pkg>.json` | Capability + downloads + `depends_on` edges |
| **NuGet** | `api.nuget.org` flat container + `.nuspec` | Capability + `depends_on` edges |
| **GitHub** | `api.github.com/repos/<owner>/<repo>` | Capability + stars/issues metrics |
| **tldr** | `tldr-pages` raw markdown (tldr.sh) | **Skill** — each example command becomes a step |
| **cheat.sh** | `cheat.sh/<topic>` | **Skill** — each `# comment` + command becomes a step |

The package registries (npm, PyPI, Crates.io, Go, RubyGems, Maven, Homebrew,
Packagist, NuGet) return their packages' real dependencies, so the pipeline
follows them (BFS) — that's where the relationship graph comes from. Maven
coordinates are `group:artifact`, Packagist are `vendor/package`. The **tldr**
and **cheat.sh** sources produce real **Skill** objects (description → `goal`,
each example → a `{ action, run }` step, the command → `environment.tools`). Set
`GITHUB_TOKEN` to raise GitHub's 60 req/hr limit.

## Bulk ingestion (crates.io dump)

The per-package BFS above is polite but bounded by how many seeds you list. For a
genuinely large **real** corpus, use the official crates.io database dump — one
~1.2 GB download containing every crate and every dependency (the sanctioned bulk
method, no API hammering):

```bash
npm run pipeline:crates -- --limit 20000      # top 20k crates by downloads → ./content
node tools/pipeline/crates-dump.mjs --limit 160000   # ~all crates
```

It streams `crates.csv` / `versions.csv` / `dependencies.csv` (≈12M rows),
materializes the top-N crates by real download count plus their real `depends_on`
edges (latest stable version, normal deps), validates every object, folds in the
curated examples, and writes a registry-ready workspace. Reaching ~10⁴–10⁵ real
objects this way is realistic; a single ecosystem cannot reach 10⁶.

## Many ecosystems via ecosyste.ms

[ecosyste.ms](https://ecosyste.ms) exposes one uniform API over 100+ package
registries. `ecosystems.mjs` uses it to ingest ecosystems we don't have dedicated
ingesters for — by default hex (Elixir), pub (Dart), CRAN (R), CPAN (Perl),
Hackage (Haskell), Clojars (Clojure), CocoaPods (Swift/ObjC), conda — fetching
the most-downloaded packages per registry and mining real `depends_on` edges from
each package's latest version:

```bash
npm run pipeline:ecosystems -- --limit 400
node tools/pipeline/ecosystems.mjs --registries hex.pm,pub.dev --limit 1000
```

Writes to `content-eco/`; serve it alongside the rest with `npm run registry:full`.

## How it works

1. **Seed** — read `config/seed.json` (curated real packages).
2. **BFS** — ingest each source concurrently; queue its real dependencies for the
   next depth, up to `--max` objects / `--depth` levels.
3. **Gate** — validate every object against the v0.1 schemas; invalid → dropped
   (reported, never written).
4. **Dedupe** — by AKID (`name@version` is immutable; first wins) and by edge.
5. **Fold examples** — merge the curated hand-authored corpus (real skills,
   workflow, knowledge, and the verification record) so content is well-rounded
   (disable with `--no-examples`).
6. **Write** — `content/objects/<type>/…`, `content/relationships/edges.json`,
   `content/verification/…`, and a real `content/.well-known/openakp.json`.

## Namespacing of ingested content

Ingested objects use the **source registry's** reverse-DNS namespace
(`org.npmjs`, `org.pypi`, `com.github.<owner>`) and carry
`provenance.method = "generated"` with `generator` + `sources`. They represent
"npmjs.org's view of this package", **not** a first-party signed publication —
that distinction is exactly what `provenance` and the
[binding rules](../../spec/01-identifiers.md#sub-namespaces) are for.

## Flags

| Flag | Default | Meaning |
|------|---------|---------|
| `--config <file>` | `config/seed.json` | source list |
| `--out <dir>` | `content` | output workspace |
| `--max N` | `200` | hard cap on objects (honest: surplus is reported, not silently dropped) |
| `--depth N` | `2` | dependency-following BFS depth |
| `--concurrency N` | `6` | parallel fetches |
| `--clean` | off | wipe the output dir first |
| `--no-github` | off | skip GitHub sources |
| `--no-examples` | off | don't fold the curated example corpus |

## Adding a source type

Drop a module in `sources/` exporting
`async ingest(name, ctx) → { objects?, edges?, deps?, skipped? }` and register it
in `run.mjs`'s `INGESTERS` map. The orchestrator handles concurrency, BFS,
validation, dedup, and writing.
