#!/usr/bin/env node
/**
 * Uji ios/build-web/Web/server.js di Node tanpa iPhone: jembatan native ditiru di sini
 * (2 lapis file: folder tulis sementara + ios/build-web/Data, HTTP lewat fetch Node).
 * Pakai fixture UID 100000001/100000002 dari backend/src/fixtures/enka (ditaruh di cache, jadi tanpa jaringan).
 *   node ios/scripts/test-web.mjs
 */
import { promises as fs, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const IOS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA = path.join(IOS, "build-web", "Data");
const RW = await fs.mkdtemp(path.join(os.tmpdir(), "gbc-ios-"));
const nodeFetch = globalThis.fetch;
let httpCalls = [];

const rel = (p) => {
  const parts = String(p).split("/").filter((s) => s && s !== ".");
  if (parts.includes("..")) throw new Error("bad path");
  return parts.join("/");
};
const enoent = { error: "no such file or directory", code: "ENOENT" };

async function bridge(msg) {
  if (msg.op === "http") {
    httpCalls.push(msg.url);
    try {
      const r = await nodeFetch(msg.url, { method: msg.method, headers: msg.headers, body: msg.body ?? undefined });
      return { status: r.status, headers: Object.fromEntries(r.headers), body: await r.text() };
    } catch (e) {
      return { status: 0, error: e.message };
    }
  }
  const r = rel(msg.path);
  const w = path.join(RW, r), b = path.join(DATA, r);
  switch (msg.op) {
    case "read":
      for (const f of [w, b]) try { return { data: await fs.readFile(f, "utf8") }; } catch {}
      return enoent;
    case "stat":
      for (const f of [w, b]) try { const s = await fs.stat(f); return { mtimeMs: s.mtimeMs, size: s.size, isDir: s.isDirectory() }; } catch {}
      return enoent;
    case "readdir": {
      const set = new Set(); let found = false;
      for (const f of [w, b]) try { (await fs.readdir(f)).forEach((x) => set.add(x)); found = true; } catch {}
      return found ? { entries: [...set].sort() } : enoent;
    }
    case "write":
      await fs.mkdir(path.dirname(w), { recursive: true });
      await fs.writeFile(w, msg.data);
      return { ok: true };
    case "mkdir":
      await fs.mkdir(w, { recursive: true });
      return { ok: true };
    case "rename":
      try { await fs.mkdir(path.dirname(path.join(RW, rel(msg.to))), { recursive: true }); await fs.rename(w, path.join(RW, rel(msg.to))); return { ok: true }; } catch { return enoent; }
    case "rm":
      try { await fs.rm(w, { recursive: true, force: msg.force }); return { ok: true }; } catch { return enoent; }
  }
  return { error: `unknown op ${msg.op}`, code: "EINVAL" };
}

// fixture Enka -> cache (mtime sekarang = masih dalam TTL, jadi tidak ke jaringan)
const FIX = path.resolve(IOS, "..", "backend", "src", "fixtures", "enka");
await fs.mkdir(path.join(RW, "cache", "enka"), { recursive: true });
for (const f of await fs.readdir(FIX)) await fs.copyFile(path.join(FIX, f), path.join(RW, "cache", "enka", f));

const ctx = { __gbcBridge: bridge, location: { href: "file:///app/Web/index.html" }, console, URL, URLSearchParams, Headers, Response, Request, setTimeout, clearTimeout, TextEncoder, TextDecoder, fetch: nodeFetch };
ctx.globalThis = ctx; ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(readFileSync(path.join(IOS, "build-web", "Web", "server.js"), "utf8"), ctx);

let fail = 0;
async function t(name, url, init, check) {
  const res = await ctx.fetch(url, init);
  const body = await res.json();
  let msg = "";
  try { msg = check(res.status, body) ?? ""; } catch (e) { msg = `FAIL ${e.message}`; }
  if (msg.startsWith("FAIL")) fail++;
  console.log(`${msg.startsWith("FAIL") ? "✗" : "✓"} ${name} [${res.status}] ${msg}`);
  if (msg.startsWith("FAIL")) console.log("   ", JSON.stringify(body).slice(0, 400));
  return body;
}
const ok = (c) => { if (!c) throw new Error("kondisi gagal"); };

await t("health", "/api/health", undefined, (s, b) => { ok(s === 200 && b.characters > 50 && b.guides > 50 && b.talents > 50); return `chars=${b.characters} guides=${b.guides} talents=${b.talents} buffs=${b.buffModules} llm=${b.llm.enabled}`; });
await t("characters", "/api/characters", undefined, (s, b) => { ok(s === 200 && b.characters.length > 50); return `${b.characters.length} karakter`; });
const enka = await t("enka fixture", "/api/enka/100000001", undefined, (s, b) => { ok(s === 200); return `nick=${b.player?.nickname ?? b.playerInfo?.nickname} chars=${(b.characters ?? []).map((c) => c.key ?? c.name).join(",")}`; });
const key = (enka.characters ?? [])[0]?.key;
if (key) {
  await t(`benchmark ${key}`, `/api/benchmark/100000001/${encodeURIComponent(key)}`, undefined, (s, b) => { ok(s === 200); return Object.keys(b).slice(0, 6).join(","); });
  await t(`damage ${key}`, `/api/damage/100000001/${encodeURIComponent(key)}`, undefined, (s, b) => { ok(s === 200); return Object.keys(b).slice(0, 6).join(","); });
  await t(`assess ${key}`, `/api/assess/100000001/${encodeURIComponent(key)}`, undefined, (s) => { ok(s === 200); });
}
await t("rotation", `/api/rotation/100000001?r=${encodeURIComponent((enka.characters ?? []).slice(0, 2).map((c) => `${c.key} E`).join(" > "))}`, undefined, (s, b) => { ok(s === 200); return s === 422 ? b.message : Object.keys(b).slice(0, 5).join(","); });
await t("primogems sources", "/api/primogems/sources", undefined, (s) => { ok(s === 200); });
await t("primogems", "/api/primogems?to=2027-03-01&welkin=1", undefined, (s, b) => { ok(s === 200); return JSON.stringify(b).slice(0, 120); });
await t("uid invalid", "/api/enka/123", undefined, (s) => { ok(s === 400); });
await t("not found", "/api/history", undefined, (s) => { ok(s === 404); });
console.log(`http ke luar: ${httpCalls.length ? httpCalls.join(", ") : "(tidak ada)"}`);
await fs.rm(RW, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
