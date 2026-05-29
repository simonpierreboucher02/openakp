// Recursively list files under a directory matching an extension.
import { readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";

export function walk(dir, ext = ".json") {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walk(full, ext));
    else if (full.endsWith(ext)) out.push(full);
  }
  return out;
}
