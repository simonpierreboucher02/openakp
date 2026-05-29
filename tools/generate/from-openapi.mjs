#!/usr/bin/env node
// Generate a Capability object from an OpenAPI 3.x document (JSON).
//
// Usage:
//   node tools/generate/from-openapi.mjs <openapi.json> [--namespace <ns>] [--out <file>]
import { readFileSync } from "node:fs";
import { finalize, emit, slugify, nowIso } from "./_emit.mjs";
import { domainToNamespace } from "../lib/akid.mjs";

function parseArgs(argv) {
  const out = { file: null, namespace: null, out: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--namespace") out.namespace = argv[++i];
    else if (a === "--out") out.out = argv[++i];
    else if (!out.file) out.file = a;
  }
  return out;
}

const opts = parseArgs(process.argv.slice(2));
if (!opts.file) {
  console.error("usage: from-openapi.mjs <openapi.json> [--namespace <ns>] [--out <file>]");
  process.exit(2);
}

const raw = readFileSync(opts.file, "utf8");
if (/\.ya?ml$/i.test(opts.file)) {
  console.error("YAML input is not supported in v0.1 — convert to JSON first (e.g. `npx js-yaml in.yaml > out.json`).");
  process.exit(2);
}
const doc = JSON.parse(raw);
if (!doc.openapi || !doc.paths) {
  console.error("not an OpenAPI 3.x document (missing `openapi`/`paths`).");
  process.exit(2);
}

const title = doc.info?.title || "API";
const slug = slugify(title);
const version = "0.1.0";
const now = nowIso();

// Determine base URL + namespace
const server = (doc.servers && doc.servers[0]?.url) || "";
let host = null;
try { host = server ? new URL(server, "https://example.com").hostname.replace(/^www\./, "") : null; } catch { /* ignore */ }
const namespace = opts.namespace || (host && host.includes(".") ? domainToNamespace(host) : "com.example");

const HTTP_METHODS = ["get", "post", "put", "patch", "delete", "head", "options"];
const operations = [];
for (const [path, item] of Object.entries(doc.paths)) {
  for (const method of HTTP_METHODS) {
    const op = item[method];
    if (!op) continue;
    const parameters = (op.parameters ?? []).map((p) => ({
      name: p.name,
      in: ["query", "path", "header"].includes(p.in) ? p.in : "query",
      type: p.schema?.type || "string",
      required: !!p.required,
      ...(p.description ? { description: p.description } : {})
    }));
    if (op.requestBody) parameters.push({ name: "body", in: "body", type: "object", required: !!op.requestBody.required });
    operations.push({
      name: op.operationId || `${method}${path.replace(/[^a-zA-Z0-9]+/g, "_")}`,
      ...(op.summary ? { summary: op.summary } : {}),
      method: method.toUpperCase(),
      path,
      ...(parameters.length ? { parameters } : {}),
      ...(op.deprecated ? { deprecated: true } : {})
    });
  }
}

const securitySchemes = doc.components?.securitySchemes || {};
const firstSec = Object.values(securitySchemes)[0];
const auth = (() => {
  if (!firstSec) return { type: "none" };
  if (firstSec.type === "apiKey") return { type: "api-key", description: `Send ${firstSec.name} in the ${firstSec.in}.` };
  if (firstSec.type === "oauth2") return { type: "oauth2" };
  if (firstSec.type === "http" && firstSec.scheme === "bearer") return { type: "bearer" };
  if (firstSec.type === "http" && firstSec.scheme === "basic") return { type: "basic" };
  return { type: "none" };
})();

const capability = finalize(
  {
    akp: "0.1",
    id: `akp:${namespace}:capability:${slug}@${version}`,
    type: "capability",
    name: title,
    slug,
    version,
    summary: (doc.info?.description || `${title} REST API.`).slice(0, 280),
    publisher: { domain: host || "example.com", name: title },
    license: doc.info?.license?.identifier || doc.info?.license?.name || "proprietary",
    created: now,
    updated: now,
    tags: ["api", slug].filter((v, i, a) => a.indexOf(v) === i),
    provider: { name: title, kind: "api", ...(server ? { url: server } : {}) },
    interface: "rest",
    ...(server ? { baseUrl: server } : {}),
    auth,
    operations,
    scores: { confidence: 0.65, freshness: 0.8 }
  },
  { generator: "openakp/from-openapi@0.1.0", sources: [{ title }], now }
);

emit(capability, opts.out);
console.error(`  ${operations.length} operation(s) extracted.`);
