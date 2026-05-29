// Bounded-concurrency worker pool. Runs `worker(item)` over `items` with at most
// `concurrency` in flight. Results preserve input order; a worker that throws
// yields { error } for that slot (the pool never rejects).
export async function runPool(items, worker, concurrency = 6) {
  const results = new Array(items.length);
  let next = 0;
  async function lane() {
    while (true) {
      const i = next++;
      if (i >= items.length) return;
      try { results[i] = await worker(items[i], i); }
      catch (e) { results[i] = { error: e?.message ?? String(e) }; }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, lane));
  return results;
}
