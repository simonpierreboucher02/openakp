// Shared schema loading + a configured Ajv (draft 2020-12) instance.
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const here = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(here, "..", "..");
export const SCHEMA_DIR = join(ROOT, "schemas");

export const SCHEMA_BY_TYPE = {
  knowledge: "https://schemas.openakp.org/v0.1/knowledge.schema.json",
  skill: "https://schemas.openakp.org/v0.1/skill.schema.json",
  workflow: "https://schemas.openakp.org/v0.1/workflow.schema.json",
  capability: "https://schemas.openakp.org/v0.1/capability.schema.json"
};
export const MANIFEST_SCHEMA = "https://schemas.openakp.org/v0.1/manifest.schema.json";
export const VERIFICATION_SCHEMA = "https://schemas.openakp.org/v0.1/verification.schema.json";
export const COMMON_SCHEMA = "https://schemas.openakp.org/v0.1/common.schema.json";

export function buildAjv() {
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);
  for (const file of readdirSync(SCHEMA_DIR)) {
    if (!file.endsWith(".schema.json")) continue;
    const schema = JSON.parse(readFileSync(join(SCHEMA_DIR, file), "utf8"));
    ajv.addSchema(schema);
  }
  // A tiny schema for validating a single relationship edge.
  ajv.addSchema(
    {
      $id: "https://schemas.openakp.org/v0.1/edge.schema.json",
      $ref: COMMON_SCHEMA + "#/$defs/relationship"
    },
    "edge"
  );
  return ajv;
}

export const EDGE_SCHEMA = "https://schemas.openakp.org/v0.1/edge.schema.json";
