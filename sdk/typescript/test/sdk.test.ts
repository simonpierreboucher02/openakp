// Tests for @openakp/sdk. Run: node test/sdk.test.ts  (Node >=22, TS type-stripping)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parseAkid, formatAkid, baseAkid, namespaceToDomain, domainToNamespace, isAkid } from "../src/akid.ts";
import { digestObject, verifyDigest } from "../src/digest.ts";
import { qualityScore, freshness } from "../src/scoring.ts";
import { OpenAKPClient, OpenAKPError } from "../src/client.ts";
// Reference implementation from the repo tooling — must agree byte-for-byte.
import { digestObject as refDigest } from "../../../tools/lib/akid.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const REPO = join(here, "..", "..", "..");
const read = (p: string) => JSON.parse(readFileSync(join(REPO, p), "utf8"));

let n = 0;
function test(name: string, fn: () => void | Promise<void>) {
  return Promise.resolve()
    .then(fn)
    .then(() => { n++; console.log(`  \x1b[32m✓\x1b[0m ${name}`); })
    .catch((e) => { console.error(`  \x1b[31m✗ ${name}\x1b[0m\n    ${e.message}`); process.exitCode = 1; });
}

console.log("\n@openakp/sdk\n");

await test("parseAkid / formatAkid round-trip", () => {
  const p = parseAkid("akp:com.docker:skill:run-container@1.0.0");
  assert.equal(p.namespace, "com.docker");
  assert.equal(p.type, "skill");
  assert.equal(p.name, "run-container");
  assert.equal(p.version, "1.0.0");
  assert.equal(formatAkid(p), "akp:com.docker:skill:run-container@1.0.0");
});

await test("parseAkid rejects bad input; isAkid is false", () => {
  assert.throws(() => parseAkid("docker/run"));
  assert.equal(isAkid("not-an-akid"), false);
  assert.equal(isAkid("akp:com.docker:skill:run-container@1.0.0"), true);
});

await test("baseAkid strips version + digest", () => {
  assert.equal(baseAkid("akp:com.docker:skill:run-container@1.0.0"), "akp:com.docker:skill:run-container");
});

await test("namespace ↔ domain conversion", () => {
  assert.equal(namespaceToDomain("com.anthropic"), "anthropic.com");
  assert.equal(namespaceToDomain("ai.anthropic"), "anthropic.ai");
  assert.equal(domainToNamespace("openakp.org"), "org.openakp");
  assert.equal(domainToNamespace("anthropic.com"), "com.anthropic");
});

await test("digest matches the reference tooling (cross-impl consistency)", () => {
  const obj = read("examples/objects/skill/docker-run-container.json");
  assert.equal(digestObject(obj), refDigest(obj));
});

await test("verifyDigest detects tampering", () => {
  const obj: any = read("examples/objects/capability/docker-cli.json");
  obj.digest = digestObject(obj);
  assert.equal(verifyDigest(obj), true);
  obj.name = "Tampered";
  assert.equal(verifyDigest(obj), false);
});

await test("qualityScore = weighted mean over present signals", () => {
  assert.equal(qualityScore(undefined), null);
  assert.equal(qualityScore({}), null);
  assert.equal(qualityScore({ confidence: 1 }), 1); // single present signal normalizes to itself
  const q = qualityScore({ verification: 1, confidence: 0 })!;
  assert.ok(q > 0.5 && q < 0.6); // 0.30/(0.30+0.25)
});

await test("freshness decays by half-life", () => {
  const now = new Date("2026-06-01T00:00:00Z");
  const sixMonthsAgo = "2025-12-03T00:00:00Z"; // ~180d
  assert.ok(Math.abs(freshness(sixMonthsAgo, 180, now) - 0.5) < 0.02);
  assert.equal(freshness("2030-01-01T00:00:00Z", 180, now), 1); // future → 1
});

// ---- Client with a mock fetch backed by the example files ----
const manifest = read("examples/.well-known/openakp.json");
const dockerSkill = read("examples/objects/skill/docker-run-container.json");

function mockFetch(routes: Record<string, unknown>) {
  return async (url: string) => {
    if (url in routes) {
      const body = routes[url];
      return { ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) };
    }
    return { ok: false, status: 404, json: async () => ({}), text: async () => "not found" };
  };
}

await test("discover() verifies namespace binding", async () => {
  const client = new OpenAKPClient({
    fetch: mockFetch({ "https://openakp.org/.well-known/openakp.json": manifest }) as any
  });
  const m = await client.discover("openakp.org");
  assert.equal(m.namespace, "org.openakp");
});

await test("discover() rejects a binding mismatch", async () => {
  const bad = { ...manifest, namespace: "com.evil" };
  const client = new OpenAKPClient({
    fetch: mockFetch({ "https://openakp.org/.well-known/openakp.json": bad }) as any
  });
  await assert.rejects(() => client.discover("openakp.org"), OpenAKPError);
});

await test("resolveObject() uses endpoints.object template", async () => {
  // Point the docker namespace's manifest at our mock object endpoint.
  const dockerManifest = {
    akp: "0.1", publisher: { domain: "docker.com" }, namespace: "com.docker", updated: "2026-05-29T00:00:00Z",
    endpoints: { object: "https://docker.com/akp/{akid}" }
  };
  const akid = "akp:com.docker:skill:run-container@1.0.0";
  const client = new OpenAKPClient({
    enforceDigest: false,
    fetch: mockFetch({
      "https://docker.com/.well-known/openakp.json": dockerManifest,
      [`https://docker.com/akp/${encodeURIComponent(akid)}`]: dockerSkill
    }) as any
  });
  const obj = await client.resolveObject(akid);
  assert.equal(obj.id, akid);
  assert.equal(obj.type, "skill");
});

await test("resolveObject() enforces digest integrity", async () => {
  const signed = { ...dockerSkill, digest: digestObject(dockerSkill) };
  const tampered = { ...signed, name: "Hacked" }; // digest no longer matches
  const dockerManifest = {
    akp: "0.1", publisher: { domain: "docker.com" }, namespace: "com.docker", updated: "x",
    endpoints: { object: "https://docker.com/akp/{akid}" }
  };
  const akid = "akp:com.docker:skill:run-container@1.0.0";
  const client = new OpenAKPClient({
    fetch: mockFetch({
      "https://docker.com/.well-known/openakp.json": dockerManifest,
      [`https://docker.com/akp/${encodeURIComponent(akid)}`]: tampered
    }) as any
  });
  await assert.rejects(() => client.resolveObject(akid), OpenAKPError);
});

await test("search() hits the registry /v0/search endpoint", async () => {
  const results = { results: [{ id: "akp:com.docker:skill:run-container@1.0.0", type: "skill", name: "Run a Container", version: "1.0.0" }] };
  const client = new OpenAKPClient({
    registry: "https://registry.openakp.org",
    fetch: mockFetch({ "https://registry.openakp.org/v0/search?q=docker&limit=5": results }) as any
  });
  const r = await client.search("docker", { limit: 5 });
  assert.equal(r.results.length, 1);
  assert.equal(r.results[0].name, "Run a Container");
});

console.log(`\n${process.exitCode ? "\x1b[31mFAILED\x1b[0m" : `\x1b[32m${n} passed\x1b[0m`}\n`);
