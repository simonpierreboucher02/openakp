#!/usr/bin/env node
// Bulk-ingest the ENTIRE English tldr-pages corpus → thousands of real Skill
// objects. Enumerates pages via the GitHub git tree (one call), fetches each
// page from the raw CDN with bounded concurrency, dedupes by command, and
// APPENDS to the workspace (does not wipe existing objects).
//
//   node tools/pipeline/skills-bulk.mjs [--out dir] [--limit N] [--concurrency N]
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { fetchJson, fetchText } from "./lib/http.mjs";
import { runPool } from "./lib/pool.mjs";
import { Store } from "./lib/store.mjs";
import { parsePage, skillFromPage } from "./sources/tldr.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..", "..");
const arg = (f, d) => { const i = process.argv.indexOf(f); return i >= 0 ? process.argv[i + 1] : d; };
const OUT = join(REPO, arg("--out", "content"));
const LIMIT = Number(arg("--limit", 100000));
const CONC = Number(arg("--concurrency", 16));
const C = { g: "\x1b[32m", y: "\x1b[33m", c: "\x1b[36m", dim: "\x1b[2m", b: "\x1b[1m", rst: "\x1b[0m" };
const now = new Date().toISOString();

// platform precedence: prefer the most general page for a given command
const PLAT_RANK = { common: 0, linux: 1, osx: 2, windows: 3, android: 4, freebsd: 5, openbsd: 6, netbsd: 7, sunos: 8, "cisco-ios": 9, dos: 10 };

async function main() {
  console.log(`\n${C.b}tldr-pages bulk skills${C.rst} → ${arg("--out", "content")}\n`);
  const tree = await fetchJson("https://api.github.com/repos/tldr-pages/tldr/git/trees/main?recursive=1");
  if (!tree.ok) { console.error("tree fetch failed:", tree.error); process.exit(1); }

  // English pages only: pages/<platform>/<cmd>.md
  const pages = tree.data.tree
    .map((t) => t.path)
    .filter((p) => /^pages\/[^/]+\/.+\.md$/.test(p))
    .map((p) => { const m = p.match(/^pages\/([^/]+)\/(.+)\.md$/); return { path: p, platform: m[1], cmd: m[2] }; });

  // dedupe by command, keeping the highest-precedence platform
  const byCmd = new Map();
  for (const pg of pages) {
    const cur = byCmd.get(pg.cmd);
    if (!cur || (PLAT_RANK[pg.platform] ?? 99) < (PLAT_RANK[cur.platform] ?? 99)) byCmd.set(pg.cmd, pg);
  }
  let targets = [...byCmd.values()].slice(0, LIMIT);
  console.log(`${C.dim}${pages.length} English pages → ${byCmd.size} unique commands; fetching ${targets.length} @ concurrency ${CONC}${C.rst}`);

  const store = new Store();
  let done = 0;
  await runPool(targets, async (t) => {
    const res = await fetchText(`https://raw.githubusercontent.com/tldr-pages/tldr/main/${t.path}`, { retries: 1, timeoutMs: 15000 });
    if (++done % 500 === 0) process.stdout.write(`${C.dim}  …${done}/${targets.length}${C.rst}\r`);
    if (!res.ok) { store.addSkipped([{ source: `tldr:${t.cmd}`, reason: res.error }]); return; }
    const obj = skillFromPage(t.cmd, t.platform, parsePage(res.text), now);
    if (obj) store.addObject(obj); else store.addSkipped([{ source: `tldr:${t.cmd}`, reason: "no examples" }]);
  }, CONC);

  console.log(`\n${C.dim}appending ${store.objects.size} skills…${C.rst}`);
  store.write(OUT, { clean: false });
  console.log(`\n${C.g}✓ ${store.objects.size} real skills${C.rst} appended (${store.skipped.length} skipped, ${store.dropped.length} dropped)\n`);
}
main().catch((e) => { console.error("skills-bulk error:", e.message); process.exit(1); });
