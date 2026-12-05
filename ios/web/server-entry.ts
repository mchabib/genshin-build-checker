/**
 * "Backend di dalam aplikasi": route Express dari backend/src dijalankan langsung di WKWebView.
 * - fetch("/api/...") dari UI  -> diarahkan ke route di bawah (tanpa server, tanpa jaringan)
 * - fetch("https://...") dari service (Enka, Enka store) -> lewat native URLSession (bebas CORS)
 * File statis (scrape-data) dan cache dibaca lewat shim node:fs -> native.
 */
import { MiniReq, MiniRes, MiniRouter } from "./shims/express";
import { bridge } from "./shims/bridge";
import { healthRouter } from "../../backend/src/routes/health.route";
import { charactersRouter } from "../../backend/src/routes/characters.route";
import { enkaRouter } from "../../backend/src/routes/enka.route";
import { checkRouter } from "../../backend/src/routes/check.route";
import { assessRouter } from "../../backend/src/routes/assess.route";
import { damageRouter } from "../../backend/src/routes/damage.route";
import { rotationRouter } from "../../backend/src/routes/rotation.route";
import { benchmarkRouter } from "../../backend/src/routes/benchmark.route";
import { primogemsRouter } from "../../backend/src/routes/primogems.route";
import { loadCharacterStore } from "../../backend/src/services/characterStore";
import { loadGuideStore } from "../../backend/src/services/guideStore";
import { loadGameDataStore } from "../../backend/src/services/gameDataStore";
import { loadBuffStore } from "../../backend/src/services/buffStore";

// /api/history sengaja tidak dipasang: itu riwayat pengunjung untuk instance yang di-hosting.
const mounts: [string, MiniRouter][] = [
  ["/api/health", healthRouter as unknown as MiniRouter],
  ["/api/characters", charactersRouter as unknown as MiniRouter],
  ["/api/enka", enkaRouter as unknown as MiniRouter],
  ["/api/check", checkRouter as unknown as MiniRouter],
  ["/api/assess", assessRouter as unknown as MiniRouter],
  ["/api/damage", damageRouter as unknown as MiniRouter],
  ["/api/rotation", rotationRouter as unknown as MiniRouter],
  ["/api/benchmark", benchmarkRouter as unknown as MiniRouter],
  ["/api/primogems", primogemsRouter as unknown as MiniRouter],
];

function parseQuery(search: string): Record<string, string | string[]> {
  const q: Record<string, string | string[]> = {};
  for (const [k, v] of new URLSearchParams(search)) {
    const prev = q[k];
    if (prev === undefined) q[k] = v;
    else q[k] = Array.isArray(prev) ? [...prev, v] : [prev, v];
  }
  return q;
}

export interface ApiResult {
  status: number;
  body: unknown;
}

export async function handleApi(method: string, pathAndQuery: string, rawBody?: string | null): Promise<ApiResult> {
  const qi = pathAndQuery.indexOf("?");
  const pathname = qi >= 0 ? pathAndQuery.slice(0, qi) : pathAndQuery;
  const search = qi >= 0 ? pathAndQuery.slice(qi + 1) : "";
  for (const [base, router] of mounts) {
    if (pathname !== base && !pathname.startsWith(`${base}/`)) continue;
    const sub = pathname.slice(base.length) || "/";
    const hit = router.match(method, sub);
    if (!hit) continue;
    let body: unknown = {};
    if (rawBody) {
      try {
        body = JSON.parse(rawBody);
      } catch {
        return { status: 400, body: { error: "bad_json" } };
      }
    }
    const req: MiniReq = { method, path: pathname, params: hit.params, query: parseQuery(search), body, headers: {} };
    const res = new MiniRes();
    const finished = new Promise<void>((resolve) => res.whenDone(resolve));
    try {
      await Promise.race([Promise.resolve(hit.route.handler(req, res, () => {})).then(() => finished), finished]);
    } catch (err) {
      console.error("unhandled error", err);
      return { status: 500, body: { error: "internal_error", message: (err as Error).message } };
    }
    return { status: res.statusCode, body: res.body ?? {} };
  }
  return { status: 404, body: { error: "not_found" } };
}

// ---------------------------------------------------------------- fetch override
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const g = globalThis as any;
const originalFetch: typeof fetch | undefined = g.fetch?.bind(g);

function apiPathOf(url: string): string | null {
  if (url.startsWith("/api/")) return url;
  try {
    const u = new URL(url, g.location?.href ?? "file:///");
    if (u.protocol === "file:" || u.protocol === "gbc:") {
      const i = u.pathname.indexOf("/api/");
      if (i >= 0) return u.pathname.slice(i) + u.search;
    }
  } catch {
    /* bukan URL */
  }
  return null;
}

function headersToObject(h: HeadersInit | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!h) return out;
  new Headers(h).forEach((v, k) => {
    out[k] = v;
  });
  return out;
}

const NULL_BODY = new Set([101, 204, 205, 304]);

async function bridgedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const method = (init?.method ?? (typeof input === "object" && "method" in input ? input.method : "GET")).toUpperCase();
  const body = typeof init?.body === "string" ? init.body : null;

  const apiPath = apiPathOf(url);
  if (apiPath) {
    const r = await handleApi(method, apiPath, body);
    return new Response(JSON.stringify(r.body), {
      status: r.status,
      headers: { "Content-Type": "application/json" },
    });
  }

  if (/^https?:\/\//i.test(url)) {
    const r = (await bridge({ op: "http", url, method, headers: headersToObject(init?.headers), body })) as {
      status: number;
      headers?: Record<string, string>;
      body?: string;
      error?: string;
    };
    if (!r || !r.status) throw new TypeError(`Network request failed: ${r?.error ?? url}`);
    return new Response(NULL_BODY.has(r.status) ? null : (r.body ?? ""), {
      status: r.status,
      headers: r.headers ?? {},
    });
  }

  if (!originalFetch) throw new TypeError(`fetch tidak tersedia untuk ${url}`);
  return originalFetch(input, init);
}

g.fetch = bridgedFetch;
g.__gbcApi = handleApi;

// warm-up data statis (sama dengan backend/src/index.ts). Non-fatal kalau gagal.
Promise.all([loadCharacterStore(), loadGuideStore(), loadGameDataStore(), loadBuffStore()]).catch((err) =>
  console.warn("[app] warm-up store gagal:", err),
);
