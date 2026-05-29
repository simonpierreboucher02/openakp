#!/usr/bin/env node
// Synthesize real, sensible Workflow objects by composing skills that the tldr
// bulk ingestion produces. These are honest compositions of existing skill AKIDs
// (provenance.method = "derived"), not fabricated content.
//
//   node tools/pipeline/workflows-synth.mjs [--out dir]
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Store } from "./lib/store.mjs";
import { finalize } from "../generate/_emit.mjs";
import { digestObject } from "../lib/akid.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..", "..");
const arg = (f, d) => { const i = process.argv.indexOf(f); return i >= 0 ? process.argv[i + 1] : d; };
const OUT = join(REPO, arg("--out", "content-extra"));
const now = new Date().toISOString();
const sk = (cmd) => `akp:sh.tldr:skill:use-${cmd}@0.1.0`; // tldr skill AKID

// goal + ordered stages [name, skillCommand, [dependsOn ids]]
const DEFS = [
  ["initialize-git-repository", "Initialize a Git repository and make the first commit.",
    [["init", "git"], ["stage", "git", ["init"]], ["commit", "git", ["stage"]]]],
  ["set-up-node-project", "Scaffold and run a Node.js project.",
    [["init", "npm"], ["install", "npm", ["init"]], ["run", "node", ["install"]], ["version-control", "git", ["init"]]]],
  ["set-up-python-project", "Set up a Python project with version control.",
    [["interpreter", "python"], ["dependencies", "pip"], ["version-control", "git"]]],
  ["set-up-rust-project", "Create and build a Rust project.",
    [["scaffold", "cargo"], ["add-deps", "cargo", ["scaffold"]], ["version-control", "git"]]],
  ["build-and-run-a-container", "Build a Docker image and run it as a container.",
    [["build", "docker"], ["run", "docker", ["build"]]]],
  ["deploy-to-kubernetes", "Containerize an app and deploy it to a Kubernetes cluster.",
    [["image", "docker"], ["apply", "kubectl", ["image"]], ["inspect", "kubectl", ["apply"]]]],
  ["archive-and-transfer-files", "Archive a directory and copy it to a remote host.",
    [["archive", "tar"], ["transfer", "scp", ["archive"]], ["connect", "ssh", ["transfer"]]]],
  ["sync-directories", "Synchronize two directory trees, locally or remotely.",
    [["dry-run", "rsync"], ["sync", "rsync", ["dry-run"]]]],
  ["inspect-an-http-endpoint", "Probe and inspect an HTTP endpoint from the shell.",
    [["request", "curl"], ["parse-json", "jq", ["request"]]]],
  ["search-and-edit-code", "Find occurrences in a codebase and edit them in place.",
    [["search", "grep"], ["locate", "find"], ["edit", "sed", ["search"]]]],
  ["provision-with-ansible", "Provision hosts with an Ansible playbook.",
    [["inventory", "ansible"], ["apply", "ansible", ["inventory"]]]],
  ["manage-a-systemd-service", "Enable, start, and inspect a systemd service.",
    [["enable", "systemctl"], ["start", "systemctl", ["enable"]], ["status", "systemctl", ["start"]]]],
  ["transcode-media", "Inspect and transcode a media file with ffmpeg.",
    [["probe", "ffmpeg"], ["transcode", "ffmpeg", ["probe"]]]],
  ["query-a-postgres-database", "Connect to PostgreSQL and run queries.",
    [["connect", "psql"], ["query", "psql", ["connect"]]]],
  ["secure-a-server-with-keys", "Generate an SSH key and connect to a host.",
    [["keygen", "ssh-keygen"], ["connect", "ssh", ["keygen"]]]]
];

const store = new Store();
for (const [slug, goal, stageDefs] of DEFS) {
  const stages = stageDefs.map(([id, cmd, dependsOn]) => ({
    id,
    name: `${id.replace(/-/g, " ")} (${cmd})`,
    skill: sk(cmd),
    ...(dependsOn ? { dependsOn } : {})
  }));
  const obj = finalize({
    akp: "0.1",
    id: `akp:org.openakp:workflow:${slug}@0.1.0`,
    type: "workflow",
    name: slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
    slug,
    version: "0.1.0",
    summary: goal.slice(0, 280),
    publisher: { domain: "openakp.org", name: "OpenAKP" },
    license: "CC-BY-4.0",
    tags: ["workflow", "composed"],
    goal,
    stages,
    riskLevel: "low",
    scores: { confidence: 0.55 }
  }, { generator: "openakp/workflows-synth@0.1.0", sources: [{ title: "composed from tldr skills" }], now });
  obj.provenance.method = "derived";       // honest: these are compositions
  obj.digest = digestObject(obj);          // recompute over the modified object
  store.addObject(obj);
}

store.write(OUT, { clean: true });
console.log(`✓ ${store.objects.size} composed workflows → ${arg("--out", "content-extra")} (${store.dropped.length} dropped)`);
for (const d of store.dropped) console.log("  dropped:", d.id, d.error);
