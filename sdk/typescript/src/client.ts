// OpenAKPClient — discovery, resolution, and registry search over HTTP(S).
import type { AkpObject, Manifest, ObjectSummary } from "./types.ts";
import { parseAkid, namespaceToDomain } from "./akid.ts";
import { verifyDigest } from "./digest.ts";

export type FetchLike = (url: string, init?: { headers?: Record<string, string> }) => Promise<{
  ok: boolean; status: number; json(): Promise<any>; text(): Promise<string>;
}>;

export interface ClientOptions {
  /** Override the fetch implementation (defaults to global fetch). */
  fetch?: FetchLike;
  /** Default registry base URL for search()/registryResolve(). */
  registry?: string;
  /** Reject resolved objects whose embedded digest does not match (default true). */
  enforceDigest?: boolean;
  headers?: Record<string, string>;
}

export class OpenAKPError extends Error {}

export class OpenAKPClient {
  private fetch: FetchLike;
  private registry?: string;
  private enforceDigest: boolean;
  private headers: Record<string, string>;
  private manifestCache = new Map<string, Manifest>();

  constructor(opts: ClientOptions = {}) {
    const f = opts.fetch ?? (globalThis.fetch as unknown as FetchLike);
    if (!f) throw new OpenAKPError("no fetch implementation available; pass opts.fetch");
    this.fetch = f;
    this.registry = opts.registry;
    this.enforceDigest = opts.enforceDigest ?? true;
    this.headers = { Accept: "application/json", ...(opts.headers ?? {}) };
  }

  private async getJson(url: string): Promise<any> {
    const res = await this.fetch(url, { headers: this.headers });
    if (!res.ok) throw new OpenAKPError(`GET ${url} → ${res.status}`);
    return res.json();
  }

  /** Fetch and cache an origin's discovery manifest. Verifies namespace↔domain binding. */
  async discover(domain: string): Promise<Manifest> {
    const host = domain.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    if (this.manifestCache.has(host)) return this.manifestCache.get(host)!;
    const manifest = (await this.getJson(`https://${host}/.well-known/openakp.json`)) as Manifest;
    if (manifest.namespace && namespaceToDomain(manifest.namespace) !== host) {
      throw new OpenAKPError(
        `namespace binding mismatch: manifest namespace ${manifest.namespace} → ${namespaceToDomain(manifest.namespace)} ≠ ${host}`
      );
    }
    this.manifestCache.set(host, manifest);
    return manifest;
  }

  /**
   * Resolve an AKID to its object document. Derives the publishing domain from
   * the AKID namespace, fetches the manifest, and uses endpoints.object.
   * Falls back to the configured registry. Enforces digest integrity when present.
   */
  async resolveObject(akid: string): Promise<AkpObject> {
    const parsed = parseAkid(akid);
    const domain = namespaceToDomain(parsed.namespace);
    let obj: AkpObject | null = null;

    try {
      const manifest = await this.discover(domain);
      const tmpl = manifest.endpoints?.object;
      if (tmpl) obj = (await this.getJson(tmpl.replace("{akid}", encodeURIComponent(akid)))) as AkpObject;
    } catch {
      /* fall through to registry */
    }
    if (!obj && this.registry) obj = await this.registryResolve(akid);
    if (!obj) throw new OpenAKPError(`could not resolve ${akid} (no origin endpoint or registry)`);

    if (this.enforceDigest && (obj.digest || parsed.digest)) {
      if (!verifyDigest(obj)) throw new OpenAKPError(`digest mismatch for ${akid}`);
      if (parsed.digest && obj.digest !== parsed.digest) {
        throw new OpenAKPError(`requested digest ${parsed.digest} ≠ resolved ${obj.digest}`);
      }
    }
    return obj;
  }

  /** Resolve an AKID from a registry's /v0/objects endpoint. */
  async registryResolve(akid: string, registry = this.registry): Promise<AkpObject> {
    if (!registry) throw new OpenAKPError("no registry configured");
    return (await this.getJson(`${registry.replace(/\/$/, "")}/v0/objects/${encodeURIComponent(akid)}`)) as AkpObject;
  }

  /** Search a registry. Returns object summaries (per spec/07-registry.md). */
  async search(
    query: string,
    opts: { type?: string; tag?: string; publisher?: string; limit?: number; registry?: string } = {}
  ): Promise<{ results: ObjectSummary[]; cursor?: string }> {
    const registry = opts.registry ?? this.registry;
    if (!registry) throw new OpenAKPError("no registry configured for search()");
    const params = new URLSearchParams({ q: query });
    if (opts.type) params.set("type", opts.type);
    if (opts.tag) params.set("tag", opts.tag);
    if (opts.publisher) params.set("publisher", opts.publisher);
    if (opts.limit) params.set("limit", String(opts.limit));
    return (await this.getJson(`${registry.replace(/\/$/, "")}/v0/search?${params}`)) as {
      results: ObjectSummary[]; cursor?: string;
    };
  }

  /** List an origin's catalog (object summaries). */
  async catalog(domain: string): Promise<ObjectSummary[]> {
    const manifest = await this.discover(domain);
    if (!manifest.catalog) throw new OpenAKPError(`${domain} publishes no catalog`);
    const data = await this.getJson(manifest.catalog);
    return (data.objects ?? data) as ObjectSummary[];
  }
}
