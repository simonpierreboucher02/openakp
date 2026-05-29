#!/usr/bin/env node
// OpenAKP batch validation harness.
// Validates the discovery manifest, every object (by its `type`), and all
// relationship edges against the canonical JSON Schemas.
//
// Usage:
//   node tools/validate.mjs                 # validate examples/
//   node tools/validate.mjs <path...>       # validate specific files/dirs
import { readFileSync, statSync } from "node:fs";
import { join, basename } from "node:path";
import { buildAjv, SCHEMA_BY_TYPE, MANIFEST_SCHEMA, VERIFICATION_SCHEMA, EDGE_SCHEMA, ROOT } from "./lib/schemas.mjs";
import { walk } from "./lib/walk.mjs";

const ajv = buildAjv();

const GREEN = "\x1b[32m", RED = "\x1b[31m", DIM = "\x1b[2m", YEL = "\x1b[33m", RST = "\x1b[0m";

let pass = 0, fail = 0;
const failures = [];

function report(file, ok, errors, label) {
  const rel = file.replace(ROOT + "/", "");
  if (ok) {
    pass++;
    console.log(`  ${GREEN}✓${RST} ${rel} ${DIM}(${label})${RST}`);
  } else {
    fail++;
    console.log(`  ${RED}✗${RST} ${rel} ${DIM}(${label})${RST}`);
    for (const e of errors ?? []) {
      console.log(`      ${RED}${e.instancePath || "/"} ${e.message}${RST}${e.params && Object.keys(e.params).length ? " " + DIM + JSON.stringify(e.params) + RST : ""}`);
    }
    failures.push(rel);
  }
}

function validateAgainst(schemaId, data, file, label) {
  const validate = ajv.getSchema(schemaId);
  if (!validate) throw new Error(`schema not loaded: ${schemaId}`);
  report(file, validate(data), validate.errors, label);
}

function validateFile(file) {
  let data;
  try {
    data = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    report(file, false, [{ instancePath: "", message: "invalid JSON: " + e.message }], "json");
    return;
  }

  // Manifest?
  if (basename(file) === "openakp.json") {
    validateAgainst(MANIFEST_SCHEMA, data, file, "manifest");
    return;
  }
  // Verification record? (has a subject + outcome, no object `type`)
  if (!Array.isArray(data) && data && data.subject !== undefined && data.outcome !== undefined) {
    validateAgainst(VERIFICATION_SCHEMA, data, file, "verification");
    return;
  }
  // Relationship array?
  if (Array.isArray(data)) {
    const validate = ajv.getSchema(EDGE_SCHEMA);
    let ok = true, errs = [];
    data.forEach((edge, i) => {
      if (!validate(edge)) {
        ok = false;
        errs.push(...validate.errors.map((e) => ({ ...e, instancePath: `/[${i}]${e.instancePath}` })));
      }
    });
    report(file, ok, errs, "edges");
    return;
  }
  // Typed object?
  const schemaId = SCHEMA_BY_TYPE[data.type];
  if (!schemaId) {
    report(file, false, [{ instancePath: "/type", message: `unknown or missing object type: ${JSON.stringify(data.type)}` }], "object");
    return;
  }
  validateAgainst(schemaId, data, file, data.type);
}

function collect(paths) {
  const files = [];
  for (const p of paths) {
    const st = statSync(p);
    if (st.isDirectory()) files.push(...walk(p, ".json"));
    else files.push(p);
  }
  return files;
}

const args = process.argv.slice(2);
const targets = args.length ? args : [join(ROOT, "examples")];

console.log(`\n${YEL}OpenAKP validation${RST} ${DIM}(schemas: v0.1)${RST}\n`);
const files = collect(targets).filter((f) => !f.includes("/dist/"));
for (const f of files) validateFile(f);

console.log(`\n${pass + fail} document(s): ${GREEN}${pass} passed${RST}, ${fail ? RED : DIM}${fail} failed${RST}`);
if (fail) {
  console.log(`${RED}Validation failed.${RST}\n`);
  process.exit(1);
}
console.log(`${GREEN}All documents conform to OpenAKP v0.1.${RST}\n`);
