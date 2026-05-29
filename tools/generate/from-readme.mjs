#!/usr/bin/env node
// Generate a Knowledge object from a Markdown document.
//
// Usage:
//   node tools/generate/from-readme.mjs <file.md> --namespace <ns> [--name <title>] [--out <file>]
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { finalize, emit, slugify, nowIso } from "./_emit.mjs";

function parseArgs(argv) {
  const out = { file: null, namespace: null, name: null, out: null, kind: "documentation" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--namespace") out.namespace = argv[++i];
    else if (a === "--name") out.name = argv[++i];
    else if (a === "--out") out.out = argv[++i];
    else if (a === "--kind") out.kind = argv[++i];
    else if (!out.file) out.file = a;
  }
  return out;
}

const opts = parseArgs(process.argv.slice(2));
if (!opts.file || !opts.namespace) {
  console.error("usage: from-readme.mjs <file.md> --namespace <ns> [--name <title>] [--kind <kind>] [--out <file>]");
  process.exit(2);
}

const body = readFileSync(opts.file, "utf8");
const h1 = body.match(/^#\s+(.+)$/m);
const title = opts.name || (h1 ? h1[1].trim() : basename(opts.file).replace(/\.[^.]+$/, ""));
const slug = slugify(title);
const version = "0.1.0";
const now = nowIso();
const wordCount = (body.match(/\S+/g) || []).length;
// Take the first non-heading, non-empty paragraph as the summary.
const summary = (body
  .split("\n")
  .map((l) => l.trim())
  .find((l) => l && !l.startsWith("#") && !l.startsWith("```")) || title).slice(0, 280);

const knowledge = finalize(
  {
    akp: "0.1",
    id: `akp:${opts.namespace}:knowledge:${slug}@${version}`,
    type: "knowledge",
    kind: opts.kind,
    name: title,
    slug,
    version,
    summary,
    publisher: { domain: opts.namespace.split(".").reverse().join("."), name: title },
    license: "CC-BY-4.0",
    created: now,
    updated: now,
    tags: [slug].slice(0, 1),
    content: { format: "markdown", body, wordCount },
    audience: ["intermediate", "agent"]
  },
  { generator: "openakp/from-readme@0.1.0", sources: [{ title: basename(opts.file) }], now }
);

emit(knowledge, opts.out);
