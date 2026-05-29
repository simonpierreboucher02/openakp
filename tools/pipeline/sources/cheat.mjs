// Ingest a real cheat.sh cheatsheet → an OpenAKP Skill object.
// Source of truth: cheat.sh (community cheatsheets). Each "# comment" line
// followed by a command becomes a { action, run } step — a different skills
// corpus from tldr-pages.
import { fetchText } from "../lib/http.mjs";
import { slugify, finalize } from "../../generate/_emit.mjs";

const NS = "sh.cheat";
const GEN = "openakp/pipeline-cheat@0.1.0";
const ANSI = /\x1b\[[0-9;]*m/g;

function parse(text) {
  const steps = [];
  let desc = null;
  for (const raw of text.replace(ANSI, "").split("\n")) {
    const line = raw.replace(/\s+$/, "");
    const t = line.trim();
    if (!t) { continue; }
    if (t.startsWith("#")) { desc = t.replace(/^#+\s*/, "").replace(/:$/, ""); continue; }
    if (desc && !t.startsWith("cheat.sh") && t.length < 400) {
      steps.push({ action: desc, run: t });
      desc = null;
    }
  }
  return steps;
}

export async function ingestCheat(topic, { now } = {}) {
  const res = await fetchText(`https://cheat.sh/${encodeURIComponent(topic)}?T`, { retries: 1, timeoutMs: 15000 });
  if (!res.ok) return { skipped: [{ source: `cheat:${topic}`, reason: res.error }] };
  if (/Unknown topic|Unknown cheat sheet/i.test(res.text)) return { skipped: [{ source: `cheat:${topic}`, reason: "unknown topic" }] };
  const steps = parse(res.text);
  if (steps.length < 2) return { skipped: [{ source: `cheat:${topic}`, reason: "too few parseable examples" }] };

  const slug = slugify(`use-${topic}`);
  const obj = finalize({
    akp: "0.1",
    id: `akp:${NS}:skill:${slug}@0.1.0`,
    type: "skill",
    name: `Use ${topic}`,
    slug,
    version: "0.1.0",
    summary: `Community cheatsheet of common ${topic} recipes.`.slice(0, 280),
    publisher: { domain: "cheat.sh", name: "cheat.sh" },
    license: "CC-BY-SA-4.0",
    tags: [...new Set([slugify(topic), "cli", "cheatsheet"].filter(Boolean))].slice(0, 32),
    goal: `Apply common recipes for ${topic} from the command line.`,
    environment: { tools: [topic] },
    steps: steps.slice(0, 14).map((s, i) => ({ id: `r-${i + 1}`, action: s.action.slice(0, 200), run: s.run })),
    riskLevel: "low",
    scores: { confidence: 0.5, community: 0.55 }
  }, { generator: GEN, sources: [{ title: `cheat.sh: ${topic}`, url: `https://cheat.sh/${topic}` }], now });

  return { objects: [obj], edges: [], deps: [] };
}
