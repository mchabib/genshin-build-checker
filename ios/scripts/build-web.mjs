#!/usr/bin/env node
/**
 * Siapkan isi aplikasi iOS (tanpa server):
 *   ios/build-web/Web/index.html  <- backend/public/index.html + <script src="server.js">
 *   ios/build-web/Web/server.js   <- route + service backend, di-bundle untuk browser (WKWebView)
 *   ios/build-web/Data/scrape-data <- data referensi statis
 *   ios/build-web/Data/cache/enka  <- Enka store (characters.json, loc.json), biar jalan tanpa internet pertama kali
 * Jalankan dari root repo setelah `npm ci` di backend/:  node ios/scripts/build-web.mjs
 */
import { createRequire } from "node:module";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const IOS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ROOT = path.resolve(IOS, "..");
const BACKEND = path.join(ROOT, "backend");
const OUT = path.join(IOS, "build-web");
const require = createRequire(path.join(BACKEND, "package.json"));
const esbuild = require("esbuild");

rmSync(OUT, { recursive: true, force: true });
mkdirSync(path.join(OUT, "Web"), { recursive: true });
mkdirSync(path.join(OUT, "Data", "cache", "enka"), { recursive: true });

const shim = (f) => path.join(IOS, "web", "shims", f);
await esbuild.build({
  entryPoints: [path.join(IOS, "web", "server-entry.ts")],
  bundle: true,
  format: "iife",
  platform: "browser",
  target: ["safari17"],
  outfile: path.join(OUT, "Web", "server.js"),
  nodePaths: [path.join(BACKEND, "node_modules")],
  alias: {
    "node:fs": shim("fs.ts"),
    fs: shim("fs.ts"),
    "node:path": shim("path.ts"),
    path: shim("path.ts"),
    express: shim("express.ts"),
  },
  banner: {
    js: 'var process = { env: { ENKA_STORE_CACHE_DIR: "/cache/enka", HISTORY_DIR: "/data" }, pid: 1 };',
  },
  logLevel: "warning",
  legalComments: "none",
  minify: true,
  sourcemap: false,
});

const html = readFileSync(path.join(BACKEND, "public", "index.html"), "utf8");
if (!/<head>/i.test(html)) throw new Error("index.html tidak punya <head>");
writeFileSync(
  path.join(OUT, "Web", "index.html"),
  html.replace(/<head>/i, '<head>\n<script src="server.js"></script>'),
);

cpSync(path.join(BACKEND, "scrape-data"), path.join(OUT, "Data", "scrape-data"), { recursive: true });

const STORE = "https://raw.githubusercontent.com/EnkaNetwork/API-docs/master/store";
for (const f of ["characters.json", "loc.json"]) {
  try {
    const res = await fetch(`${STORE}/${f}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    writeFileSync(path.join(OUT, "Data", "cache", "enka", f), await res.text());
    console.log(`[build-web] Enka store ${f} ok`);
  } catch (err) {
    console.warn(`[build-web] gagal ambil ${f} (${err.message}); aplikasi akan ambil sendiri saat online`);
  }
}
console.log(`[build-web] selesai -> ${OUT}`);
