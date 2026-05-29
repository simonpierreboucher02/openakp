// OpenAKP homepage — knowledge-graph hero, count-up stats, and live registry search.
"use strict";

// ----- Config: candidate registry endpoints -----
const REGISTRY_CANDIDATES = ["http://localhost:8787", "http://localhost:8799"];
let REGISTRY = null;

// ----- Composite quality score (mirrors spec/05-scoring.md) -----
const W = { verification: 0.3, confidence: 0.25, freshness: 0.2, executionSuccess: 0.15, reputation: 0.07, community: 0.03 };
function quality(s) {
  if (!s) return null;
  let n = 0, d = 0;
  for (const k in W) if (typeof s[k] === "number") { n += W[k] * s[k]; d += W[k]; }
  return d ? n / d : null;
}

// ----- Embedded fallback snapshot (used when the registry is offline) -----
const SNAPSHOT = [
  { id: "akp:com.docker:skill:run-container@1.0.0", type: "skill", name: "Run a Container with Docker", summary: "Pull an image and run it as a container, mapping a port and verifying it serves traffic.", tags: ["docker", "containers", "devops"], scores: { confidence: .92, freshness: .95, verification: .97, executionSuccess: .96, community: .7, reputation: .95 } },
  { id: "akp:com.vercel:skill:deploy-nextjs@1.0.0", type: "skill", name: "Deploy a Next.js App to Vercel", summary: "Deploy a Next.js project to Vercel from the CLI and verify the production URL responds.", tags: ["nextjs", "vercel", "deployment"], scores: { confidence: .9, freshness: .93, verification: .94, executionSuccess: .93, community: .75, reputation: .9 } },
  { id: "akp:com.anthropic:capability:messages-api@1.2.0", type: "capability", name: "Anthropic Messages API", summary: "Generate responses from Claude models via a REST endpoint with tool use, streaming, and caching.", tags: ["anthropic", "claude", "llm", "api"], scores: { confidence: .93, freshness: .96, verification: .9, community: .85, reputation: .95 } },
  { id: "akp:com.docker:capability:docker-cli@1.0.0", type: "capability", name: "Docker CLI", summary: "Command-line interface to build, run, and manage containers and images.", tags: ["docker", "cli", "containers"], scores: { confidence: .94, freshness: .92, verification: .95, community: .9, reputation: .95 } },
  { id: "akp:org.openakp:workflow:publish-research-paper@0.1.0", type: "workflow", name: "Publish a Research Paper", summary: "End-to-end scientific workflow from literature review through peer review and submission.", tags: ["research", "science", "workflow"], scores: { confidence: .8, freshness: 1, verification: .6, community: .4, reputation: .85 } },
  { id: "akp:org.openakp:knowledge:protocol-overview@0.1.0", type: "knowledge", name: "OpenAKP Protocol Overview", summary: "What OpenAKP is, the object model, and how agents discover knowledge via the manifest.", tags: ["openakp", "protocol", "standard"], scores: { confidence: .95, freshness: 1, verification: .8, community: .5, reputation: .9 } }
].map(o => ({ ...o, version: o.id.split("@")[1], publisher: o.id.split(":")[1].split(".").reverse().join("."), quality: quality(o.scores) }));

// ===== Knowledge-graph hero canvas =====
(function graph() {
  const canvas = document.getElementById("graph");
  if (!canvas || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const ctx = canvas.getContext("2d");
  let w, h, dpr, nodes = [], links = [];

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = canvas.clientWidth; h = canvas.clientHeight;
    canvas.width = w * dpr; canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.max(28, Math.min(70, Math.floor(w / 22)));
    nodes = Array.from({ length: count }, () => ({
      x: Math.random() * w, y: Math.random() * h,
      vx: (Math.random() - .5) * .25, vy: (Math.random() - .5) * .25,
      r: Math.random() * 1.8 + 1.1
    }));
  }
  const COLORS = ["#6ea8fe", "#b48cff", "#4fe0c0"];
  function step() {
    ctx.clearRect(0, 0, w, h);
    for (const n of nodes) {
      n.x += n.vx; n.y += n.vy;
      if (n.x < 0 || n.x > w) n.vx *= -1;
      if (n.y < 0 || n.y > h) n.vy *= -1;
    }
    // links
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i], b = nodes[j];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < 130) {
          ctx.globalAlpha = (1 - d / 130) * 0.5;
          ctx.strokeStyle = "rgba(110,168,254,0.5)";
          ctx.lineWidth = 0.6;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
      }
    }
    // nodes
    ctx.globalAlpha = 1;
    nodes.forEach((n, i) => {
      ctx.fillStyle = COLORS[i % COLORS.length];
      ctx.beginPath(); ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2); ctx.fill();
    });
    requestAnimationFrame(step);
  }
  resize();
  window.addEventListener("resize", resize);
  step();
})();

// ===== Real counts (no fabricated numbers) =====
// Offline fallback = the actual current figures of this repository's workspace.
const SNAPSHOT_STATS = {
  counts: { knowledge: 1, skill: 2, workflow: 1, capability: 3, relationship: 5 },
  publishers: 4,
  verification: { records: 1, runs: 250, successes: 243, rate: 243 / 250 }
};
const SNAPSHOT_VERIFICATIONS = [
  { name: "Run a Container with Docker", outcome: "passed", runs: 250, successes: 243, rate: 243 / 250, ranAt: "2027-01-14T09:00:00Z" }
];
// Real example skills, shown when the registry is offline.
const SNAPSHOT_SKILLS = [
  { id: "akp:com.docker:skill:run-container@1.0.0", name: "Run a Container with Docker", goal: "Run a published container image locally and confirm it is serving on a mapped port.", steps: 2, tools: ["docker"], publisher: "docker.com", quality: 0.94 },
  { id: "akp:com.vercel:skill:deploy-nextjs@1.0.0", name: "Deploy a Next.js App to Vercel", goal: "Deploy a Next.js application to Vercel production and confirm the URL serves HTTP 200.", steps: 3, tools: ["node", "vercel"], publisher: "vercel.com", quality: 0.91 }
];

const fmtNum = (n) =>
  n >= 1e9 ? (n / 1e9).toFixed(2) + "B" :
  n >= 1e6 ? (n / 1e6).toFixed(2) + "M" :
  n >= 1e4 ? (n / 1e3).toFixed(1) + "K" :
  new Intl.NumberFormat("en-US").format(n);

function countTo(el, target) {
  if (!el) return;
  const dur = 1100, t0 = performance.now();
  const tick = (t) => {
    const p = Math.min(1, (t - t0) / dur);
    const e = 1 - Math.pow(1 - p, 3);
    el.textContent = fmtNum(Math.floor(target * e));
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function populateStats(stats) {
  const c = stats.counts || {};
  countTo(document.getElementById("stKnowledge"), c.knowledge || 0);
  countTo(document.getElementById("stSkill"), c.skill || 0);
  countTo(document.getElementById("stWorkflow"), c.workflow || 0);
  countTo(document.getElementById("stCapability"), c.capability || 0);
  countTo(document.getElementById("stRelationship"), c.relationship || 0);
  countTo(document.getElementById("stVerify"), stats.verification?.runs || 0);
}

function populateSkills(skills) {
  const list = document.getElementById("skillsList");
  if (!list) return;
  if (!skills || !skills.length) { list.innerHTML = `<div class="empty">No skills yet — run the pipeline to ingest some.</div>`; return; }
  list.innerHTML = skills.slice(0, 9).map((s) => {
    const q = typeof s.quality === "number" ? s.quality : 0;
    const tools = (s.tools || []).slice(0, 4).map((t) => `<span class="skill-tool">${escapeHtml(t)}</span>`).join("");
    return `<div class="skill-card clickable" data-akid="${escapeHtml(s.id)}">
      <div class="skill-top">
        <span class="skill-name">${escapeHtml(s.name)}</span>
        <span class="skill-run">${s.steps || 0} steps</span>
      </div>
      <div class="skill-goal">${escapeHtml(s.goal || s.summary || "")}</div>
      <div class="skill-tools">${tools}</div>
      <div class="skill-foot">
        <span class="skill-pub">${escapeHtml(s.publisher || "")}</span>
        <span class="skill-q"><span class="q-bar" style="width:64px"><span class="q-fill" style="width:${Math.round(q * 100)}%"></span></span></span>
      </div>
    </div>`;
  }).join("");
}

function populateVerifications(records) {
  const list = document.getElementById("verifyList");
  if (!list) return;
  if (!records || !records.length) {
    list.innerHTML = `<div class="empty">No verification records yet.</div>`;
    return;
  }
  list.innerHTML = records.slice(0, 8).map((r) => {
    const passed = r.outcome === "passed";
    const running = r.outcome === "running";
    const rate = typeof r.rate === "number" ? `${(r.rate * 100).toFixed(1)}%` : "";
    const runs = r.runs ? `${new Intl.NumberFormat("en-US").format(r.runs)} runs` : "";
    const meta = running ? "in progress" : [rate, runs].filter(Boolean).join(" · ");
    return `<div class="verify-row">
      <span class="v-status ${passed ? "v-pass" : "v-run"}">${passed ? "✓ passed" : running ? "● running" : "✗ " + escapeHtml(r.outcome)}</span>
      <span class="v-name">${escapeHtml(r.name)}</span>
      <span class="v-meta">${escapeHtml(meta)}</span>
    </div>`;
  }).join("");
}

// ===== Object detail page (routed, not a modal) =====
const $landing = document.getElementById("landing");
const $objectView = document.getElementById("objectView");
let currentObject = null; // { o, n } — kept so the graph can redraw on resize

function bars(score) {
  const q = typeof score === "number" ? score : 0;
  return `<span class="q-bar" style="width:90px"><span class="q-fill" style="width:${Math.round(q * 100)}%"></span></span>`;
}
function codeBlock(text) {
  return `<div class="code"><button class="copy" data-copy="${escapeHtml(text)}">copy</button><pre>${escapeHtml(text)}</pre></div>`;
}
function chips(items, cls = "d-chip") {
  return (items || []).map((t) => `<span class="${cls}">${escapeHtml(t)}</span>`).join("");
}
// A reasonably complete Markdown → HTML renderer (headings, lists, blockquotes,
// fenced + inline code, links, bold/italic, hr). Output wrapped in .md.
function renderMarkdown(src) {
  if (!src) return "";
  const fences = [];
  let s = src.replace(/```(\w*)\n?([\s\S]*?)```/g, (_, _lang, code) => { fences.push(code.replace(/\n$/, "")); return ` ${fences.length - 1} `; });
  s = escapeHtml(s);
  const inline = (t) => t
    .replace(/!?\[([^\]]+)\]\(([^)\s]+)\)/g, (m, txt, url) => `<a href="${url}" target="_blank" rel="noopener">${txt}</a>`)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>")
    .replace(/`([^`]+)`/g, "<code>$1</code>");
  const lines = s.split("\n");
  let html = "", i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const fence = line.trim().match(/^ (\d+) $/);
    if (fence) { html += `<pre><code>${escapeHtml(fences[+fence[1]])}</code></pre>`; i++; continue; }
    if (/^\s*$/.test(line)) { i++; continue; }
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) { const lvl = Math.min(h[1].length, 3); html += `<h${lvl}>${inline(h[2])}</h${lvl}>`; i++; continue; }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) { html += "<hr>"; i++; continue; }
    if (/^\s*>/.test(line)) { const q = []; while (i < lines.length && /^\s*>/.test(lines[i])) { q.push(lines[i].replace(/^\s*>\s?/, "")); i++; } html += `<blockquote>${inline(q.join(" "))}</blockquote>`; continue; }
    if (/^\s*([-*+]|\d+\.)\s+/.test(line)) {
      const ol = /^\s*\d+\./.test(line); const items = [];
      while (i < lines.length && /^\s*([-*+]|\d+\.)\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*([-*+]|\d+\.)\s+/, "")); i++; }
      html += `<${ol ? "ol" : "ul"}>${items.map((it) => `<li>${inline(it)}</li>`).join("")}</${ol ? "ol" : "ul"}>`; continue;
    }
    const para = [];
    while (i < lines.length && !/^\s*$/.test(lines[i]) && !/^(#{1,6}\s|\s*>|\s*([-*+]|\d+\.)\s)/.test(lines[i]) && !/^ \d+ $/.test(lines[i].trim())) { para.push(lines[i]); i++; }
    html += `<p>${inline(para.join(" "))}</p>`;
  }
  return `<div class="md">${html}</div>`;
}

async function getObject(akid) {
  if (REGISTRY) {
    try { const r = await fetch(`${REGISTRY}/v0/objects/${encodeURIComponent(akid)}`); if (r.ok) return await r.json(); } catch { /* fall back */ }
  }
  return [...SNAPSHOT, ...SNAPSHOT_SKILLS].find((o) => o.id === akid || o.id.split("@")[0] === akid.split("@")[0]) || null;
}
async function getNeighbors(akid) {
  if (!REGISTRY) return { out: [], inc: [] };
  try {
    const g = await (await fetch(`${REGISTRY}/v0/graph/${encodeURIComponent(akid)}?direction=both&depth=1`)).json();
    const id = g.root;
    return {
      out: g.edges.filter((e) => e.from === id),
      inc: g.edges.filter((e) => e.to === id)
    };
  } catch { return { out: [], inc: [] }; }
}

function relList(edges, dir) {
  if (!edges.length) return "";
  return `<div class="d-rel">${edges.slice(0, 40).map((e) => {
    const other = dir === "out" ? e.to : e.from;
    const short = other.replace(/^akp:/, "").split("@")[0];
    return `<span class="d-link" data-akid="${escapeHtml(other)}">${escapeHtml(e.type)} → ${escapeHtml(short)}</span>`;
  }).join("")}</div>`;
}

function section(title, inner) { return inner ? `<div class="d-section"><h4>${title}</h4>${inner}</div>` : ""; }

function renderScores(scores) {
  if (!scores) return "";
  const rows = Object.entries(scores).map(([k, v]) => `<div class="d-score"><span class="lbl">${escapeHtml(k)}</span>${bars(v)}<span class="q-val">${(+v).toFixed(2)}</span></div>`).join("");
  return section("Quality scores", `<div class="d-scores">${rows}</div>`);
}

function renderSkill(o) {
  const env = o.environment || {};
  const steps = (o.steps || []).map((s, i) => `
    <div class="step">
      <div><span class="step-n">${i + 1}</span><span class="step-act">${escapeHtml(s.action || s.title || "")}</span></div>
      ${s.run ? codeBlock(s.run) : ""}
      ${s.expect ? `<div class="step-expect">expect: ${escapeHtml(s.expect)}</div>` : ""}
    </div>`).join("");
  const validation = (o.validation || []).map((v) => `<div class="step"><div class="step-act">${escapeHtml(v.check || "")}</div>${v.run ? codeBlock(v.run) : ""}</div>`).join("");
  return [
    section("Goal", `<div class="d-goal">${escapeHtml(o.goal || "")}</div>`),
    (env.tools || env.os) ? section("Environment", `<div class="d-chips">${chips([...(env.os || []), ...(env.tools || [])])}</div>${env.privileges ? `<div class="d-meta">privileges: ${escapeHtml(env.privileges)} · risk: ${escapeHtml(o.riskLevel || "—")}</div>` : ""}`) : "",
    section(`Steps (${(o.steps || []).length})`, steps),
    validation ? section("Validation", validation) : ""
  ].join("");
}

function renderCapability(o, n) {
  const inst = o.installation;
  const ops = (o.operations || []).slice(0, 12).map((op) => `<div class="d-op"><span class="m">${escapeHtml(op.method || "")}</span><span>${escapeHtml(op.name || "")}${op.path ? ` <span class="dim">${escapeHtml(op.path)}</span>` : ""}</span></div>`).join("");
  const metrics = o.metrics && Object.keys(o.metrics).length ? `<div class="d-meta">${Object.entries(o.metrics).map(([k, v]) => `${k}: ${new Intl.NumberFormat("en-US").format(v)}`).join(" · ")}</div>` : "";
  return [
    section("Provider", `<div class="d-meta">${escapeHtml(o.provider?.name || "")} · ${escapeHtml(o.provider?.kind || "")} · interface: ${escapeHtml(o.interface || "")}</div>${o.provider?.repository ? `<div class="d-meta"><a class="copy" href="${escapeHtml(o.provider.repository)}" target="_blank" rel="noopener">${escapeHtml(o.provider.repository)}</a></div>` : ""}${metrics}`),
    inst ? section("Install", codeBlock(inst.command || `${inst.manager} ${inst.package}`)) : "",
    ops ? section("Operations", `<div class="d-ops">${ops}</div>`) : "",
    n.out.length ? section(`Depends on (${n.out.length})`, relList(n.out, "out")) : "",
    n.inc.length ? section(`Used by (${n.inc.length})`, relList(n.inc, "in")) : ""
  ].join("");
}

function renderKnowledge(o) {
  return [
    o.content?.body ? section("Content", renderMarkdown(o.content.body)) : "",
    o.content?.uri ? section("Content", `<a class="d-link" href="${escapeHtml(o.content.uri)}" target="_blank" rel="noopener">${escapeHtml(o.content.uri)}</a>`) : "",
    o.topics?.length ? section("Topics", `<div class="d-chips">${chips(o.topics)}</div>`) : "",
    o.references?.length ? section("References", `<div class="d-rel">${o.references.map((r) => `<a class="d-link" href="${escapeHtml(r.url || "#")}" target="_blank" rel="noopener">${escapeHtml(r.title || r.url || r.akid || "ref")}</a>`).join("")}</div>`) : ""
  ].join("");
}

function renderWorkflow(o) {
  const stages = (o.stages || []).map((s, i) => `<div class="step"><div><span class="step-n">${i + 1}</span><span class="step-act">${escapeHtml(s.name || s.id)}</span></div>${s.description ? `<div class="step-expect">${escapeHtml(s.description)}</div>` : ""}${s.dependsOn?.length ? `<div class="step-expect">after: ${escapeHtml(s.dependsOn.join(", "))}</div>` : ""}</div>`).join("");
  return section(`Stages (${(o.stages || []).length})`, stages);
}

// Interactive neighborhood graph (canvas, radial layout, clickable nodes).
function shortName(akid) { return ((akid.split(":")[3] || akid).split("@")[0]) || akid; }
function drawGraph(canvas, obj, n) {
  const ctx = canvas.getContext("2d");
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = canvas.clientWidth || 300, H = canvas.clientHeight || 300;
  canvas.width = W * dpr; canvas.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);

  const map = new Map();
  for (const e of n.out) if (!map.has(e.to)) map.set(e.to, { akid: e.to, dir: "out" });
  for (const e of n.inc) { if (map.has(e.from)) map.get(e.from).dir = "both"; else map.set(e.from, { akid: e.from, dir: "in" }); }
  let nodes = [...map.values()];
  const extra = Math.max(0, nodes.length - 22);
  if (extra) nodes = nodes.slice(0, 22);

  const cx = W / 2, cy = H / 2, R = Math.min(W, H) / 2 - 30;
  const pts = [];
  nodes.forEach((nd, i) => {
    const a = (i / nodes.length) * Math.PI * 2 - Math.PI / 2;
    nd.x = cx + R * Math.cos(a); nd.y = cy + R * Math.sin(a);
    ctx.strokeStyle = nd.dir === "in" ? "rgba(79,224,192,.35)" : "rgba(110,168,254,.35)";
    ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(nd.x, nd.y); ctx.stroke();
  });
  ctx.textAlign = "center";
  nodes.forEach((nd) => {
    ctx.fillStyle = nd.dir === "in" ? "#4fe0c0" : nd.dir === "both" ? "#b48cff" : "#6ea8fe";
    ctx.beginPath(); ctx.arc(nd.x, nd.y, 5, 0, Math.PI * 2); ctx.fill();
    const s = shortName(nd.akid);
    ctx.fillStyle = "#8b93a7"; ctx.font = "10px ui-monospace, monospace";
    ctx.fillText(s.length > 13 ? s.slice(0, 12) + "…" : s, nd.x, nd.y < cy ? nd.y - 9 : nd.y + 16);
    pts.push({ x: nd.x, y: nd.y, akid: nd.akid });
  });
  const grad = ctx.createLinearGradient(cx - 12, cy, cx + 12, cy);
  grad.addColorStop(0, "#6ea8fe"); grad.addColorStop(1, "#4fe0c0");
  ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(cx, cy, 11, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#e9edf6"; ctx.font = "bold 11px -apple-system, sans-serif";
  const fs = shortName(obj.id);
  ctx.fillText(fs.length > 16 ? fs.slice(0, 15) + "…" : fs, cx, cy - 17);
  if (extra) { ctx.fillStyle = "#5a6175"; ctx.font = "10px ui-monospace, monospace"; ctx.fillText(`+${extra} more neighbors`, cx, H - 4); }
  if (!nodes.length) { ctx.fillStyle = "#5a6175"; ctx.font = "12px -apple-system, sans-serif"; ctx.fillText("no linked objects", cx, cy + 28); }

  const at = (ev) => { const r = canvas.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; };
  canvas.onclick = (ev) => { const m = at(ev); const hit = pts.find((p) => Math.hypot(p.x - m.x, p.y - m.y) < 11); if (hit) location.hash = encodeURIComponent(hit.akid); };
  canvas.onmousemove = (ev) => { const m = at(ev); canvas.style.cursor = pts.some((p) => Math.hypot(p.x - m.x, p.y - m.y) < 11) ? "pointer" : "default"; };
}

function renderObjectPage(o, n) {
  let main = "";
  if (o.type === "skill") main = renderSkill(o);
  else if (o.type === "capability") main = renderCapability(o, n);
  else if (o.type === "knowledge") main = renderKnowledge(o);
  else if (o.type === "workflow") main = renderWorkflow(o);
  const rel = (o.type !== "capability") && (n.out.length || n.inc.length)
    ? section("Relationships", relList(n.out, "out") + relList(n.inc, "in")) : "";
  const rawLink = REGISTRY ? `${REGISTRY}/v0/objects/${encodeURIComponent(o.id)}` : null;
  $objectView.innerHTML = `
    <div class="obj-back" data-back>← Back to OpenAKP</div>
    <div class="d-crumb"><span data-back>Registry</span> <span class="sep">/</span> <span>${escapeHtml(o.type)}</span> <span class="sep">/</span> <span class="cur">${escapeHtml(o.slug || o.name)}</span></div>
    <div class="d-head"><span class="d-type">${escapeHtml(o.type)}</span>${o.scores ? `<span class="d-qpill">quality ${(quality(o.scores) ?? 0).toFixed(2)}</span>` : ""}</div>
    <div class="d-title">${escapeHtml(o.name)}</div>
    <div class="d-akid">${escapeHtml(o.id)} <span class="copy" data-copy="${escapeHtml(o.id)}">copy</span>${rawLink ? ` <a class="copy" href="${escapeHtml(rawLink)}" target="_blank" rel="noopener">raw JSON ↗</a>` : ""}</div>
    <div class="d-meta">${escapeHtml(o.publisher?.name || o.publisher?.domain || "")} · ${escapeHtml(o.license || "")} ${o.tags?.length ? "· " + o.tags.slice(0, 8).join(", ") : ""}</div>
    ${o.summary ? `<div class="d-meta" style="color:var(--text);margin-top:12px;max-width:680px">${escapeHtml(o.summary)}</div>` : ""}
    <div class="obj-grid">
      <div class="obj-main">${main}${rel}</div>
      <aside class="obj-side">
        <div class="graph-card">
          <h4>Knowledge graph</h4>
          <canvas id="objGraph"></canvas>
          <div class="graph-legend"><span><i style="background:#6ea8fe"></i>depends on</span><span><i style="background:#4fe0c0"></i>used by</span></div>
        </div>
        ${renderScores(o.scores)}
      </aside>
    </div>`;
  const canvas = document.getElementById("objGraph");
  if (canvas) requestAnimationFrame(() => drawGraph(canvas, o, n));
}

async function showObject(akid) {
  $landing.hidden = true; $objectView.hidden = false; window.scrollTo(0, 0);
  $objectView.innerHTML = `<div class="obj-back" data-back>← Back to OpenAKP</div><div class="d-loading">Loading ${escapeHtml(akid)}…</div>`;
  const [o, n] = await Promise.all([getObject(akid), getNeighbors(akid)]);
  if (!o) { $objectView.innerHTML = `<div class="obj-back" data-back>← Back to OpenAKP</div><div class="d-loading">Couldn't load <code>${escapeHtml(akid)}</code>.<br><span class="dim">Run <code>npm run registry</code> for full detail.</span></div>`; return; }
  currentObject = { o, n };
  try {
    renderObjectPage(o, n);
  } catch (e) {
    $objectView.innerHTML = `<div class="obj-back" data-back>← Back to OpenAKP</div><div class="d-loading">Failed to render <code>${escapeHtml(akid)}</code>.<br><span class="dim">${escapeHtml(e.message)}</span></div>`;
  }
}
function goLanding() { $objectView.hidden = true; $landing.hidden = false; currentObject = null; }
function route() {
  const h = decodeURIComponent(location.hash.slice(1));
  if (h.startsWith("akp:")) showObject(h); else goLanding();
}

// delegated events: navigate on [data-akid], copy buttons, back control
document.addEventListener("click", (e) => {
  const copy = e.target.closest("[data-copy]");
  if (copy) { navigator.clipboard?.writeText(copy.dataset.copy); const t = copy.textContent; copy.textContent = "copied"; setTimeout(() => (copy.textContent = t), 1200); return; }
  if (e.target.closest("[data-back]")) { if (location.hash) history.pushState("", document.title, location.pathname + location.search); goLanding(); return; }
  const link = e.target.closest("a[href]");
  if (link) return; // let real links work
  const hit = e.target.closest("[data-akid]");
  if (hit) { location.hash = encodeURIComponent(hit.dataset.akid); }
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$objectView.hidden) { if (location.hash) history.pushState("", document.title, location.pathname + location.search); goLanding(); } });
window.addEventListener("hashchange", route);
window.addEventListener("resize", () => { if (!$objectView.hidden && currentObject) { const c = document.getElementById("objGraph"); if (c) drawGraph(c, currentObject.o, currentObject.n); } });

// ===== Registry detection + search =====
const $q = document.getElementById("q");
const $results = document.getElementById("results");
const $source = document.getElementById("searchSource");
const $badge = document.getElementById("liveBadge");
const $liveText = document.getElementById("liveText");
const $statsNote = document.getElementById("statsNote");
let activeType = "";
let activeEco = ""; // ecosystem = a tag filter (npm, pypi, cargo, …)

function escapeHtml(s) { return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

function render(items) {
  if (!items.length) { $results.innerHTML = `<div class="empty">No matches. Try “docker”, “deploy”, or “anthropic”.</div>`; return; }
  $results.innerHTML = items.map((o) => {
    const q = (o.quality ?? quality(o.scores) ?? 0);
    return `<div class="result clickable" data-akid="${escapeHtml(o.id)}">
      <div><div class="result-type">${escapeHtml(o.type)}</div></div>
      <div>
        <div class="result-name">${escapeHtml(o.name)} <span class="view-hint">view →</span></div>
        <div class="result-id">${escapeHtml(o.id)}</div>
        ${o.summary ? `<div class="result-id" style="color:var(--muted)">${escapeHtml(o.summary)}</div>` : ""}
      </div>
      <div class="result-q">
        <div class="q-bar"><div class="q-fill" style="width:${Math.round(q * 100)}%"></div></div>
        <div class="q-val">${q.toFixed(2)}</div>
      </div>
    </div>`;
  }).join("");
}

function localSearch(query) {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  let items = SNAPSHOT.map((o) => {
    const hay = `${o.id} ${o.name} ${o.summary} ${o.tags.join(" ")}`.toLowerCase();
    let rel = terms.length ? 0 : 1;
    for (const t of terms) if (hay.includes(t)) rel++;
    return { o, rel };
  }).filter((x) => x.rel > 0);
  if (activeType) items = items.filter((x) => x.o.type === activeType);
  if (activeEco) items = items.filter((x) => (x.o.tags || []).includes(activeEco));
  items.sort((a, b) => b.rel - a.rel || (b.o.quality ?? 0) - (a.o.quality ?? 0));
  return items.map((x) => x.o);
}

async function runSearch() {
  const query = $q.value.trim();
  if (REGISTRY) {
    try {
      const params = new URLSearchParams({ q: query, limit: "24" });
      if (activeType) params.set("type", activeType);
      if (activeEco) params.set("tag", activeEco);
      const r = await fetch(`${REGISTRY}/v0/search?${params}`);
      const data = await r.json();
      $source.textContent = `live registry (${REGISTRY})`;
      render(data.results || []);
      return;
    } catch { /* fall back */ }
  }
  $source.textContent = "embedded snapshot";
  render(localSearch(query));
}

// debounce
let timer;
$q.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(runSearch, 140); });
document.getElementById("typeFilter").addEventListener("click", (e) => {
  const btn = e.target.closest("button"); if (!btn) return;
  activeType = btn.dataset.type;
  document.querySelectorAll("#typeFilter button").forEach((b) => b.classList.toggle("active", b === btn));
  runSearch();
});
document.getElementById("ecoFilter").addEventListener("click", (e) => {
  const btn = e.target.closest("button"); if (!btn) return;
  activeEco = btn.dataset.eco;
  document.querySelectorAll("#ecoFilter button").forEach((b) => b.classList.toggle("active", b === btn));
  runSearch();
});

async function loadRealData() {
  // Try the live registry first; every number shown is real (registry or repo snapshot).
  for (const base of REGISTRY_CANDIDATES) {
    try {
      const r = await fetch(`${base}/v0/stats`, { signal: AbortSignal.timeout(800) });
      if (!r.ok) continue;
      const stats = await r.json();
      REGISTRY = base;
      $badge.classList.add("online");
      $liveText.textContent = "registry live";
      populateStats(stats);
      if ($statsNote) {
        $statsNote.innerHTML = `Live from the reference registry — ${stats.objects} objects, ${stats.publishers} publisher(s). Early figures; OpenAKP grows as origins publish (<a href="#roadmap">roadmap</a>).`;
      }
      try {
        const v = await (await fetch(`${base}/v0/verifications`)).json();
        populateVerifications(v.records);
      } catch { populateVerifications(SNAPSHOT_VERIFICATIONS); }
      try {
        const sk = await (await fetch(`${base}/v0/skills?limit=9`)).json();
        populateSkills(sk.skills);
        const ss = document.getElementById("skillsSource");
        if (ss) ss.textContent = `· ${sk.count} skill(s) live from ${base}`;
      } catch { populateSkills(SNAPSHOT_SKILLS); }
      return;
    } catch { /* try next candidate */ }
  }
  // Offline: use the repository's real current figures, clearly labelled.
  populateStats(SNAPSHOT_STATS);
  populateVerifications(SNAPSHOT_VERIFICATIONS);
  populateSkills(SNAPSHOT_SKILLS);
  const ss = document.getElementById("skillsSource");
  if (ss) ss.textContent = "· registry offline — showing example skills";
  if ($statsNote) {
    $statsNote.innerHTML = `Current reference-repository figures (registry offline). Run <code>npm run registry</code> for live data. OpenAKP grows as origins publish (<a href="#roadmap">roadmap</a>).`;
  }
}

// ===== Sources catalog (places & databases to ingest) =====
let SOURCES = [];
let srcCat = "";
async function loadSources() {
  try { SOURCES = (await (await fetch("./sources.json")).json()).sources || []; }
  catch { SOURCES = []; }
  renderSources();
}
function renderSources() {
  const list = document.getElementById("srcList");
  if (!list) return;
  const q = (document.getElementById("srcQ")?.value || "").toLowerCase().trim();
  let items = SOURCES.filter((s) => {
    if (srcCat && s.category !== srcCat) return false;
    if (!q) return true;
    return `${s.name} ${s.category} ${s.method} ${s.note} ${s.ingest} ${s.status}`.toLowerCase().includes(q);
  });
  items.sort((a, b) => (a.status === b.status ? a.name.localeCompare(b.name) : a.status === "live" ? -1 : 1));
  const liveN = SOURCES.filter((s) => s.status === "live").length;
  list.innerHTML = items.map((s) => `
    <div class="src-card">
      <div class="src-top"><span class="src-name">${escapeHtml(s.name)}</span><span class="src-badge ${s.status === "live" ? "src-live" : "src-cand"}">${s.status}</span></div>
      <div class="src-note">${escapeHtml(s.note || "")}</div>
      <div class="src-meta"><span class="src-method">${escapeHtml(s.method)}</span><span>${escapeHtml(s.category)}</span><a class="src-link" href="${escapeHtml(s.url)}" target="_blank" rel="noopener">${escapeHtml((s.url || "").replace(/^https?:\/\//, ""))} ↗</a></div>
      <div class="src-meta">ingest: <code style="color:var(--accent-3);font-family:var(--mono)">${escapeHtml(s.ingest || "")}</code></div>
    </div>`).join("") + `<div class="src-count" style="grid-column:1/-1">showing ${items.length} of ${SOURCES.length} sources · ${liveN} live, ${SOURCES.length - liveN} candidates</div>`;
}
document.getElementById("srcQ")?.addEventListener("input", () => { clearTimeout(window.__srcTimer); window.__srcTimer = setTimeout(renderSources, 120); });
document.getElementById("srcFilter")?.addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  srcCat = b.dataset.cat;
  document.querySelectorAll("#srcFilter button").forEach((x) => x.classList.toggle("active", x === b));
  renderSources();
});

// init — load real stats/verifications/skills, run the first search, then route
// (opens a deep-linked object page if the URL carries #akp:...).
loadRealData().finally(() => {
  runSearch();
  route();
});
loadSources();
