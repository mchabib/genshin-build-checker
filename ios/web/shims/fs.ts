/**
 * Pengganti `node:fs` (cuma `promises`) untuk aplikasi iOS. File dibaca dari 2 lapis di native:
 * folder tulis (Application Support) dulu, lalu data bawaan bundle (scrape-data, cache Enka store).
 * Semua tulisan masuk ke folder tulis.
 */
import { bridge } from "./bridge";

interface Reply {
  error?: string;
  code?: string;
  [k: string]: unknown;
}

async function call(op: string, p: unknown, extra: Record<string, unknown> = {}): Promise<Reply> {
  const path = String(p);
  const r = (await bridge({ op, path, ...extra })) as Reply;
  if (r && r.error) {
    const e = new Error(`${r.code ?? "EIO"}: ${r.error}, ${op} '${path}'`) as Error & { code?: string; path?: string };
    e.code = r.code ?? "EIO";
    e.path = path;
    throw e;
  }
  return r;
}

export const promises = {
  async readFile(p: unknown, _opts?: unknown): Promise<string> {
    return (await call("read", p)).data as string;
  },
  async writeFile(p: unknown, data: unknown, _opts?: unknown): Promise<void> {
    await call("write", p, { data: typeof data === "string" ? data : String(data) });
  },
  async readdir(p: unknown): Promise<string[]> {
    return (await call("readdir", p)).entries as string[];
  },
  async stat(p: unknown) {
    const r = await call("stat", p);
    const mtimeMs = Number(r.mtimeMs);
    return {
      mtimeMs,
      mtime: new Date(mtimeMs),
      size: Number(r.size ?? 0),
      isDirectory: () => r.isDir === true,
      isFile: () => r.isDir !== true,
    };
  },
  async access(p: unknown): Promise<void> {
    await call("stat", p);
  },
  async mkdir(p: unknown, _opts?: unknown): Promise<void> {
    await call("mkdir", p);
  },
  async rename(from: unknown, to: unknown): Promise<void> {
    await call("rename", from, { to: String(to) });
  },
  async rm(p: unknown, opts?: { force?: boolean }): Promise<void> {
    await call("rm", p, { force: opts?.force === true });
  },
  async mkdtemp(): Promise<string> {
    throw new Error("mkdtemp tidak didukung di aplikasi iOS");
  },
};

export default { promises };
