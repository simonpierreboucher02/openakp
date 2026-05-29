// Integration tests: boot the reference registry and drive it BOTH via raw HTTP
// and through the official @openakp/sdk TypeScript client.
// Run: node registry/test/registry.test.mjs
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createRegistry } from "../server.mjs";
import { OpenAKPClient } from "../../sdk/typescript/src/index.ts";
import { digestObject } from "../../tools/lib/akid.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..", "..");

let n = 0;
async function test(name, fn) {
  try { await fn(); n++; console.log(`  \x1b[32m✓\x1b[0m ${name}`); }
  catch (e) { console.error(`  \x1b[31m✗ ${name}\x1b[0m\n    ${e.message}`); process.exitCode = 1; }
}

const { server } = createRegistry({ root: join(REPO, "examples") });
await new Promise((r) => server.listen(0, r));
const port = server.address().port;
const base = `http://localhost:${port}`;
const client = new OpenAKPClient({ registry: base, enforceDigest: true });

console.log("\nOpenAKP registry (integration)\n");

await test("GET /.well-known/openakp.json serves a manifest", async () => {
  const m = await (await fetch(`${base}/.well-known/openakp.json`)).json();
  assert.equal(m.akp, "0.1");
  assert.ok(m.counts.skill >= 2);
});

await test("SDK search() returns ranked summaries with quality scores", async () => {
  const { results } = await client.search("docker", { limit: 5 });
  assert.ok(results.length >= 2);
  assert.equal(results[0].publisher, "docker.com");
  assert.ok(typeof results[0].quality === "number");
  // ranked by relevance then quality (descending quality among equal relevance)
  assert.ok(results[0].quality >= results[results.length - 1].quality - 1e-9 || results.length === 1);
});

await test("SDK search() honors the type filter", async () => {
  const { results } = await client.search("docker", { type: "capability" });
  assert.ok(results.length >= 1);
  assert.ok(results.every((r) => r.type === "capability"));
});

await test("SDK registryResolve() resolves a version-less AKID", async () => {
  const obj = await client.registryResolve("akp:com.docker:skill:run-container");
  assert.equal(obj.id, "akp:com.docker:skill:run-container@1.0.0");
  assert.equal(obj.type, "skill");
});

await test("404 for an unknown AKID", async () => {
  const res = await fetch(`${base}/v0/objects/${encodeURIComponent("akp:org.openakp:skill:nope@1.0.0")}`);
  assert.equal(res.status, 404);
});

await test("GET /v0/graph traverses the cross-object graph", async () => {
  const g = await (await fetch(`${base}/v0/graph/${encodeURIComponent("akp:com.docker:skill:run-container")}?direction=both&depth=2`)).json();
  assert.ok(g.nodes.length >= 2);
  assert.ok(g.edges.some((e) => e.type === "uses"));
});

await test("GET /v0/verification aggregates records", async () => {
  const v = await (await fetch(`${base}/v0/verification/${encodeURIComponent("akp:com.docker:skill:run-container")}`)).json();
  assert.ok(v.records.length >= 1);
  assert.ok(v.aggregate.verification > 0.9 && v.aggregate.verification <= 1);
  assert.equal(v.aggregate.runs, 250);
});

await test("POST /v0/objects rejects unauthenticated", async () => {
  const res = await fetch(`${base}/v0/objects`, { method: "POST", body: "{}" });
  assert.equal(res.status, 401);
});

await test("POST /v0/objects ingests a valid object, then search finds it", async () => {
  const obj = {
    akp: "0.1",
    id: "akp:org.openakp:capability:registry-api@0.1.0",
    type: "capability",
    name: "OpenAKP Registry API",
    version: "0.1.0",
    summary: "The reference registry read API.",
    publisher: { domain: "openakp.org", name: "OpenAKP" },
    provider: { name: "OpenAKP Registry", kind: "service" },
    interface: "rest",
    tags: ["registry", "openakp"]
  };
  obj.digest = digestObject(obj);
  const res = await fetch(`${base}/v0/objects`, {
    method: "POST",
    headers: { Authorization: "Bearer test", "Content-Type": "application/json" },
    body: JSON.stringify(obj)
  });
  assert.equal(res.status, 201);
  const { results } = await client.search("registry api");
  assert.ok(results.some((r) => r.id === obj.id));
  // and it now resolves with intact digest (SDK enforces integrity)
  const resolved = await client.registryResolve(obj.id);
  assert.equal(resolved.digest, obj.digest);
});

await test("POST /v0/objects rejects a schema-invalid object (422)", async () => {
  const res = await fetch(`${base}/v0/objects`, {
    method: "POST",
    headers: { Authorization: "Bearer test", "Content-Type": "application/json" },
    body: JSON.stringify({ akp: "0.1", type: "skill", id: "akp:org.openakp:skill:bad@1.0.0" }) // missing required goal/steps/name/...
  });
  assert.equal(res.status, 422);
});

await test("GET /v0/stats returns real aggregate counts", async () => {
  const s = await (await fetch(`${base}/v0/stats`)).json();
  assert.equal(s.counts.skill, 2);
  assert.ok(s.counts.capability >= 3); // an earlier test may have ingested one
  assert.ok(s.objects >= 7);
  assert.ok(s.publishers >= 3);
  assert.equal(s.verification.runs, 250);
  assert.equal(s.verification.successes, 243);
  assert.ok(Math.abs(s.verification.rate - 0.972) < 1e-9);
});

await test("GET /v0/verifications returns real records with names", async () => {
  const v = await (await fetch(`${base}/v0/verifications`)).json();
  assert.ok(v.records.length >= 1);
  const rec = v.records[0];
  assert.equal(rec.name, "Run a Container with Docker");
  assert.equal(rec.runs, 250);
  assert.ok(Math.abs(rec.rate - 0.972) < 1e-9);
});

await test("GET /v0/skills returns enriched skills (goal, steps, tools)", async () => {
  const d = await (await fetch(`${base}/v0/skills?limit=10`)).json();
  assert.ok(d.skills.length >= 2);
  const docker = d.skills.find((s) => s.id.startsWith("akp:com.docker:skill:run-container"));
  assert.ok(docker, "expected the docker skill");
  assert.equal(docker.steps, 2);
  assert.deepEqual(docker.tools, ["docker"]);
  assert.ok(docker.goal && docker.goal.length > 0);
});

server.close();
console.log(`\n${process.exitCode ? "\x1b[31mFAILED\x1b[0m" : `\x1b[32m${n} passed\x1b[0m`}\n`);
