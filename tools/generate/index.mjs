#!/usr/bin/env node
// OpenAKP generation pipeline dispatcher.
//
//   node tools/generate/index.mjs github <owner>/<repo> [...]
//   node tools/generate/index.mjs openapi <openapi.json> [...]
//   node tools/generate/index.mjs readme <file.md> --namespace <ns> [...]
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const GENERATORS = {
  github: "from-github.mjs",
  openapi: "from-openapi.mjs",
  readme: "from-readme.mjs"
};

const [sub, ...rest] = process.argv.slice(2);

if (!sub || sub === "--help" || sub === "-h" || !GENERATORS[sub]) {
  const known = Object.keys(GENERATORS).join(", ");
  console.log(`OpenAKP generation pipeline

Usage: openakp generate <source> [args]

Sources:
  github   <owner>/<repo>     Generate a Capability (+ --knowledge) from a GitHub repo
  openapi  <openapi.json>     Generate a Capability from an OpenAPI 3.x document
  readme   <file.md>          Generate a Knowledge object from Markdown (needs --namespace)

Examples:
  node tools/generate/index.mjs github vercel/next.js --knowledge
  node tools/generate/index.mjs openapi ./openapi.json --out examples/objects/capability/api.json
  node tools/generate/index.mjs readme ./README.md --namespace org.openakp

Available sources: ${known}`);
  process.exit(sub && !GENERATORS[sub] ? 2 : 0);
}

const child = spawn(process.execPath, [join(here, GENERATORS[sub]), ...rest], { stdio: "inherit" });
child.on("exit", (code) => process.exit(code ?? 0));
