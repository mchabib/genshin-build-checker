/**
 * Pengganti `express` yang sangat kecil: cukup `Router()` + get/post/delete, `req.params/query/body/headers`,
 * `res.status().json()`. Route di backend/src/routes dipakai apa adanya.
 */
export interface MiniReq {
  method: string;
  path: string;
  params: Record<string, string>;
  query: Record<string, string | string[]>;
  body: unknown;
  headers: Record<string, string>;
}

export class MiniRes {
  statusCode = 200;
  body: unknown = undefined;
  headers: Record<string, string> = {};
  done = false;
  private onDone: (() => void) | null = null;
  whenDone(cb: () => void) {
    this.onDone = cb;
  }
  status(code: number) {
    this.statusCode = code;
    return this;
  }
  set(k: string, v: string) {
    this.headers[k.toLowerCase()] = v;
    return this;
  }
  setHeader(k: string, v: string) {
    return this.set(k, v);
  }
  json(body: unknown) {
    this.body = body;
    this.finish();
    return this;
  }
  send(body: unknown) {
    return this.json(body);
  }
  end() {
    this.finish();
    return this;
  }
  private finish() {
    if (this.done) return;
    this.done = true;
    this.onDone?.();
  }
}

type Handler = (req: MiniReq, res: MiniRes, next: () => void) => unknown;

interface Route {
  method: string;
  regex: RegExp;
  keys: string[];
  handler: Handler;
}

function compile(pattern: string): { regex: RegExp; keys: string[] } {
  const keys: string[] = [];
  const src = pattern
    .replace(/\/+$/, "")
    .split("/")
    .map((seg) => {
      if (seg.startsWith(":")) {
        keys.push(seg.slice(1));
        return "([^/]+)";
      }
      return seg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    })
    .join("/");
  return { regex: new RegExp(`^${src}/?$`), keys };
}

export class MiniRouter {
  routes: Route[] = [];
  private add(method: string, pattern: string, handler: Handler) {
    const { regex, keys } = compile(pattern);
    this.routes.push({ method, regex, keys, handler });
    return this;
  }
  get(p: string, h: Handler) {
    return this.add("GET", p, h);
  }
  post(p: string, h: Handler) {
    return this.add("POST", p, h);
  }
  delete(p: string, h: Handler) {
    return this.add("DELETE", p, h);
  }
  put(p: string, h: Handler) {
    return this.add("PUT", p, h);
  }
  match(method: string, subPath: string): { route: Route; params: Record<string, string> } | null {
    for (const route of this.routes) {
      if (route.method !== method) continue;
      const m = route.regex.exec(subPath || "/");
      if (!m) continue;
      const params: Record<string, string> = {};
      route.keys.forEach((k, i) => {
        params[k] = decodeURIComponent(m[i + 1]);
      });
      return { route, params };
    }
    return null;
  }
}

export function Router(): MiniRouter {
  return new MiniRouter();
}

export type Request = MiniReq;
export type Response = MiniRes;
export type NextFunction = () => void;

const express = { Router };
export default express;
