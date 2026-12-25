/** Reads listings' own pages for their full descriptions, with the browser. Only the program in worker/ uses this. */
import type { Page } from "playwright-core";
import { boardHosts } from "../catalog";
import { descriptionFromPage, descriptionMarkup, type DescriptionBatch } from "../description";
import type { JobSource } from "../types";
import { SiteRefusedError } from "./errors";
import type { BoardSession } from "./types";

// Code run in the page stays free of named inner functions: the program's TypeScript loader would break them.
const readParts = (page: Page) => page.evaluate((markup) => ({
  scripts: Array.from(document.querySelectorAll("script[type='application/ld+json']"), (script) => script.textContent ?? ""),
  markup: document.querySelector(markup)?.innerHTML ?? "",
}), descriptionMarkup);

const sourceOf = (host: string) => (Object.entries(boardHosts) as Array<[JobSource, RegExp]>)
  .find(([, pattern]) => pattern.test(host))?.[0];

/**
 * Sites side by side, one page at a time on each (the browser layer pauses between pages of a site), stopping on a
 * site that pushes back. Pages not reached by `deadline` are left for a later run.
 */
export async function readListingPages(
  urls: string[],
  open: (source: JobSource) => Promise<BoardSession>,
  { deadline }: { deadline: number },
): Promise<DescriptionBatch> {
  const byHost = new Map<string, string[]>();
  for (const value of urls) {
    const host = new URL(value).hostname;
    byHost.set(host, [...(byHost.get(host) ?? []), value]);
  }
  const descriptions: Record<string, string> = {};
  const limited: string[] = [];
  let left = 0;

  await Promise.all([...byHost].map(async ([host, pages]) => {
    const source = sourceOf(host);
    if (!source) return;
    const session = await open(source);
    try {
      for (const [index, address] of pages.entries()) {
        if (Date.now() > deadline) {
          left += pages.length - index;
          return;
        }
        try {
          const { page, url } = await session.visit(address, { ready: `script[type='application/ld+json'], ${descriptionMarkup}`, attempts: 2 });
          // A listing that moved to another site has no description to read.
          if (new URL(url).hostname !== host) continue;
          const text = descriptionFromPage(await readParts(page));
          if (text) descriptions[address] = text;
        } catch (error) {
          // A robots.txt rule covers single pages; a refusal or a limit covers the site.
          if (error instanceof SiteRefusedError && error.reason !== "robots") {
            limited.push(host);
            return;
          }
          // A page that does not load is skipped; a later run tries again.
        }
      }
    } finally {
      await session.close();
    }
  }));
  return { descriptions, limited, left };
}
