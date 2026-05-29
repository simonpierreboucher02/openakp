// Shared helpers for generators: stamp provenance + digest, validate, and emit.
import { writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname } from "node:path";
import { buildAjv, SCHEMA_BY_TYPE } from "../lib/schemas.mjs";
import { digestObject } from "../lib/akid.mjs";

const ajv = buildAjv();

// A fixed timestamp may be passed in; Date is intentionally injectable so output
// is reproducible in tests. Generators pass `new Date().toISOString()`.
export function finalize(obj, { generator, sources = [], now }) {
  obj.provenance = {
    method: "generated",
    generator,
    sources,
    ...(now ? { generatedAt: now } : {})
  };
  obj.digest = digestObject(obj);
  return obj;
}

export function validateObject(obj) {
  const schemaId = SCHEMA_BY_TYPE[obj.type];
  if (!schemaId) return { ok: false, errors: [{ message: `unknown type: ${obj.type}` }] };
  const validate = ajv.getSchema(schemaId);
  const ok = validate(obj);
  return { ok, errors: validate.errors ?? [] };
}

export function emit(obj, outPath) {
  const { ok, errors } = validateObject(obj);
  if (!ok) {
    console.error(`✗ generated object failed validation (${obj.id}):`);
    for (const e of errors) console.error(`    ${e.instancePath || "/"} ${e.message}`);
    process.exit(1);
  }
  const json = JSON.stringify(obj, null, 2);
  if (!outPath || outPath === "-") {
    process.stdout.write(json + "\n");
  } else {
    if (!existsSync(dirname(outPath))) mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, json + "\n");
    console.error(`✓ wrote ${obj.id} -> ${outPath}`);
  }
  return obj;
}

export function slugify(s) {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 128) || "item";
}

export function nowIso() {
  return new Date().toISOString();
}
