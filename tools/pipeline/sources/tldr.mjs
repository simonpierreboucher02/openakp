// Ingest a real tldr-pages page → an OpenAKP Skill object.
// Source of truth: the tldr-pages project (tldr.sh) raw markdown. Each page is a
// command with concrete example invocations, which map directly onto a Skill:
//   page description  → goal
//   each example      → a step { action, run }
//   the command       → environment.tools
import { fetchText } from "../lib/http.mjs";
import { slugify, finalize } from "../../generate/_emit.mjs";

const NS = "sh.tldr"; // tldr.sh
const GEN = "openakp/pipeline-tldr@0.1.0";
const PLATFORMS = ["common", "linux", "osx", "windows"];
const OS = { common: ["any"], linux: ["linux"], osx: ["macos"], windows: ["windows"] };
const RAW = (p, cmd) => `https://raw.githubusercontent.com/tldr-pages/tldr/main/pages/${p}/${encodeURIComponent(cmd)}.md`;

export function parsePage(md) {
  const lines = md.split("\n");
  let title = null;
  const descLines = [];
  const steps = [];
  let pendingDesc = null;
  for (const raw of lines) {
    const line = raw.trim();
    if (!title && line.startsWith("# ")) { title = line.slice(2).trim(); continue; }
    if (line.startsWith("> ")) {
      const d = line.slice(2).trim();
      if (!/^More information/i.test(d)) descLines.push(d.replace(/\.$/, ""));
      continue;
    }
    if (line.startsWith("- ")) { pendingDesc = line.slice(2).replace(/:$/, "").trim(); continue; }
    const cmd = line.match(/^`(.+)`$/);
    if (cmd && pendingDesc) {
      steps.push({ action: pendingDesc, run: cmd[1] });
      pendingDesc = null;
    }
  }
  return { title, description: descLines.join(" "), steps };
}

// Build a Skill object from an already-parsed tldr page. Shared by ingestTldr
// (per-command) and skills-bulk.mjs (the whole tldr corpus). Returns null if the
// page has no usable examples.
export function skillFromPage(cmd, platform, page, now) {
  if (!page || !page.steps.length) return null;
  const title = page.title || cmd;
  const slug = slugify(`use-${title}`);
  return finalize({
    akp: "0.1",
    id: `akp:${NS}:skill:${slug}@0.1.0`,
    type: "skill",
    name: `Use ${title}`,
    slug,
    version: "0.1.0",
    summary: (page.description || `Common usage of the ${title} command.`).slice(0, 280),
    publisher: { domain: "tldr.sh", name: "tldr-pages" },
    license: "CC-BY-4.0",
    tags: [...new Set([slugify(title), "cli", "command-line", platform].filter(Boolean))].slice(0, 32),
    goal: page.description || `Use the ${title} command-line tool effectively.`,
    environment: { os: OS[platform] || ["any"], tools: [title] },
    steps: page.steps.slice(0, 12).map((s, i) => ({ id: `ex-${i + 1}`, action: s.action, run: s.run })),
    riskLevel: "low",
    scores: { confidence: 0.55, community: 0.6 }
  }, { generator: GEN, sources: [{ title: `tldr: ${title}`, url: `https://github.com/tldr-pages/tldr/blob/main/pages/${platform}/${cmd}.md` }], now });
}

export async function ingestTldr(cmd, { now } = {}) {
  for (const p of PLATFORMS) {
    const res = await fetchText(RAW(p, cmd), { retries: 1 });
    if (res.ok) {
      const obj = skillFromPage(cmd, p, parsePage(res.text), now);
      if (obj) return { objects: [obj], edges: [], deps: [] };
      return { skipped: [{ source: `tldr:${cmd}`, reason: "no parseable examples" }] };
    }
  }
  return { skipped: [{ source: `tldr:${cmd}`, reason: "page not found on any platform" }] };
}
