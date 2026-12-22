/** Test helpers: a browser pool whose pages come from memory, so tests never reach a real site. */
import type { BrowserContext, Route } from "playwright-core";
import { createBrowserPool, type PoolOptions } from "./browser";

/** A page's HTML, or a status and body, or a request that is never answered. */
export type Fixture = string | { status?: number; body?: string; hang?: boolean };

export function fixtureSite(pages: Record<string, Fixture | Fixture[]>) {
  const requests: string[] = [];
  const headers: Record<string, string>[] = [];
  const prepare = async (context: BrowserContext) => {
    await context.route("**/*", async (route: Route) => {
      const url = route.request().url();
      // Chrome asks for this by itself, at times of its own.
      if (url.endsWith("/favicon.ico")) return route.fulfill({ status: 404 });
      requests.push(url);
      headers.push(route.request().headers());
      const entry = pages[url];
      // A list answers one request after another, then repeats its last.
      const fixture = Array.isArray(entry) ? entry[Math.min(requests.filter((seen) => seen === url).length, entry.length) - 1] : entry;
      if (fixture === undefined) return route.fulfill({ status: 404, contentType: "text/html", body: "<title>Not found</title>" });
      if (typeof fixture === "object" && fixture.hang) return;
      const { status = 200, body = "" } = typeof fixture === "string" ? { body: fixture } : fixture;
      return route.fulfill({ status, contentType: "text/html; charset=utf-8", body });
    });
  };
  return { prepare, requests, headers };
}

export const testPool = (site: ReturnType<typeof fixtureSite>, options: PoolOptions = {}) => createBrowserPool({
  prepare: site.prepare,
  allowed: async () => true,
  hostGapMs: 0,
  backoffMs: 10,
  readyTimeoutMs: 500,
  scrollWaitMs: 100,
  navigationTimeoutMs: 5_000,
  log: () => undefined,
  ...options,
});
