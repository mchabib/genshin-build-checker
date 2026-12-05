/** Pengganti `node:path` (posix, cwd = "/") untuk aplikasi iOS. */
function normalizeParts(p: string): string {
  const abs = p.startsWith("/");
  const out: string[] = [];
  for (const seg of p.split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") {
      if (out.length && out[out.length - 1] !== "..") out.pop();
      else if (!abs) out.push("..");
    } else out.push(seg);
  }
  const s = out.join("/");
  return abs ? `/${s}` : s || ".";
}

export const sep = "/";
export function normalize(p: string): string {
  return normalizeParts(p);
}
export function join(...parts: string[]): string {
  return normalizeParts(parts.filter((x) => x !== "").join("/"));
}
export function resolve(...parts: string[]): string {
  let acc = "";
  for (const p of parts) {
    if (!p) continue;
    acc = p.startsWith("/") ? p : acc ? `${acc}/${p}` : p;
  }
  return normalizeParts(acc.startsWith("/") ? acc : `/${acc}`);
}
export function dirname(p: string): string {
  const n = normalizeParts(p);
  const i = n.lastIndexOf("/");
  if (i < 0) return ".";
  return i === 0 ? "/" : n.slice(0, i);
}
export function basename(p: string, ext?: string): string {
  const b = normalizeParts(p).split("/").pop() ?? "";
  return ext && b.endsWith(ext) ? b.slice(0, -ext.length) : b;
}
export function extname(p: string): string {
  const b = basename(p);
  const i = b.lastIndexOf(".");
  return i > 0 ? b.slice(i) : "";
}
export function isAbsolute(p: string): boolean {
  return p.startsWith("/");
}

const path = { sep, normalize, join, resolve, dirname, basename, extname, isAbsolute };
export default path;
