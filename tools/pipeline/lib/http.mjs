// Resilient JSON fetch: timeout, retry with backoff, and rate-limit awareness.
// Returns { ok, status, data, error }. Never throws — the pipeline must always
// finish and report honestly what succeeded and what didn't.

export async function fetchJson(url, { headers = {}, timeoutMs = 12000, retries = 3 } = {}) {
  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": "openakp-pipeline/0.1", Accept: "application/json", ...headers },
        signal: AbortSignal.timeout(timeoutMs)
      });
      if (res.status === 429 || (res.status >= 500 && res.status < 600)) {
        // transient — honor Retry-After when present, else exponential backoff
        const ra = Number(res.headers.get("retry-after"));
        const waitMs = Number.isFinite(ra) && ra > 0 ? ra * 1000 : 400 * 2 ** attempt;
        if (attempt < retries) { await sleep(waitMs); continue; }
        return { ok: false, status: res.status, error: `HTTP ${res.status} after ${retries} retries` };
      }
      if (res.status === 404) return { ok: false, status: 404, error: "not found" };
      if (!res.ok) return { ok: false, status: res.status, error: `HTTP ${res.status}` };
      return { ok: true, status: res.status, data: await res.json() };
    } catch (e) {
      lastErr = e;
      if (attempt < retries) { await sleep(300 * 2 ** attempt); continue; }
    }
  }
  return { ok: false, status: 0, error: lastErr?.message ?? "network error" };
}

// Same resilience, but for plain-text payloads (go.mod, markdown, …).
export async function fetchText(url, { headers = {}, timeoutMs = 12000, retries = 3 } = {}) {
  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": "openakp-pipeline/0.1", ...headers },
        signal: AbortSignal.timeout(timeoutMs)
      });
      if (res.status === 429 || (res.status >= 500 && res.status < 600)) {
        const ra = Number(res.headers.get("retry-after"));
        const waitMs = Number.isFinite(ra) && ra > 0 ? ra * 1000 : 400 * 2 ** attempt;
        if (attempt < retries) { await sleep(waitMs); continue; }
        return { ok: false, status: res.status, error: `HTTP ${res.status} after ${retries} retries` };
      }
      if (res.status === 404) return { ok: false, status: 404, error: "not found" };
      if (!res.ok) return { ok: false, status: res.status, error: `HTTP ${res.status}` };
      return { ok: true, status: res.status, text: await res.text() };
    } catch (e) {
      lastErr = e;
      if (attempt < retries) { await sleep(300 * 2 ** attempt); continue; }
    }
  }
  return { ok: false, status: 0, error: lastErr?.message ?? "network error" };
}

export function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
