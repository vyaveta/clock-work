/**
 * The one browser the program drives. Each search gets its own context (cookies and storage are not shared), a few
 * at a time, and pages of one site are opened one after another with a pause between.
 *
 * The browser says what it is: its own user agent, with the app's name added. Nothing hides that it is automated,
 * and a site that refuses it is reported, not worked around. The settings are documented in
 * documentation/JOB_SCRAPER.md.
 */
import { chromium, type Browser, type BrowserContext, type BrowserContextOptions, type Page, type Response, type Route } from "playwright-core";
import { SiteRefusedError } from "@/features/executions/components/job-scraper/boards/errors";
import type { BoardSession } from "@/features/executions/components/job-scraper/boards/types";
import { boardHosts, boardNames } from "@/features/executions/components/job-scraper/catalog";
import { allowedByRobots } from "@/features/executions/components/job-scraper/description";
import type { JobSource } from "@/features/executions/components/job-scraper/types";
import { log as writeLog, type Log } from "./log";

/** One consistent setup: a desktop in India, which is where these job boards are mostly searched from. */
export const contextSettings = {
  locale: "en-IN",
  timezoneId: "Asia/Kolkata",
  viewport: { width: 1366, height: 768 },
  screen: { width: 1366, height: 768 },
  // Keeps every request visible to the rules below.
  serviceWorkers: "block",
} satisfies BrowserContextOptions;

export const userAgentName = "ClockworkJobSearch/1.0";

/** Not needed to read listings. */
const heavy = new Set(["image", "media", "font"]);
/** Pages of a public job board have no business asking for addresses on this computer or its network. */
const privateHost = /^(?:localhost|.+\.localhost|.+\.local|0\.0\.0\.0|127(?:\.\d+){3}|10(?:\.\d+){3}|192\.168(?:\.\d+){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d+){2}|169\.254(?:\.\d+){2}|\[(?:::1?|f[cd][0-9a-f:]*|fe80[0-9a-f:]*)\])$/i;
const challenge = /access denied|request blocked|unusual traffic|captcha|are you (?:a )?(?:human|robot)|verify(?:ing)? (?:that )?you(?:'re| are)? (?:a )?human|just a moment/i;
const signInPath = /(?:^|\/)(?:login|log-in|signin|sign-in|authwall|checkpoint|auth)(?:\/|$)/i;

export type PoolOptions = {
  /** Starts the browser. */
  launch?: () => Promise<Browser>;
  /** Whether robots.txt allows a page. */
  allowed?: (url: URL) => Promise<boolean>;
  /** Sets up each new context before the pool's own rules; tests answer pages from here. */
  prepare?: (context: BrowserContext) => Promise<void>;
  /** Searches open at once. */
  maxSessions?: number;
  /** Least time between two pages of the same site. */
  hostGapMs?: number;
  navigationTimeoutMs?: number;
  /** How long to wait for a page's listings to show. */
  readyTimeoutMs?: number;
  /** How long to wait for more listings after scrolling. */
  scrollWaitMs?: number;
  /** The first wait before trying a failed load again; it doubles each time. */
  backoffMs?: number;
  /** The browser closes after this long without a search. */
  idleCloseMs?: number;
  log?: Log;
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export const launchChromium = () => chromium.launch({
  // Playwright leaves this off. It keeps a page that breaks out of the browser away from the computer. Where it can't
  // work, the browser doesn't start: there is no way around it on purpose.
  chromiumSandbox: true,
  // The full Chromium build in its new headless mode, which renders like a window would.
  channel: "chromium",
  headless: true,
  // The program closes the browser itself, after letting running searches finish.
  handleSIGINT: false,
  handleSIGTERM: false,
});

export function createBrowserPool({
  launch = launchChromium,
  allowed = allowedByRobots,
  prepare,
  maxSessions = 3,
  hostGapMs = 1_500,
  navigationTimeoutMs = 30_000,
  readyTimeoutMs = 10_000,
  scrollWaitMs = 1_500,
  backoffMs = 2_000,
  idleCloseMs = 2 * 60_000,
  log = writeLog,
}: PoolOptions = {}) {
  type Running = { browser: Browser; userAgent: string };
  let starting: Promise<Running> | undefined;
  let browser: Browser | undefined;
  let active = 0;
  let closed = false;
  let idle: ReturnType<typeof setTimeout> | undefined;
  const waiting: Array<() => void> = [];
  const nextVisit = new Map<string, number>();

  async function start(): Promise<Running> {
    const launched = await launch();
    browser = launched;
    launched.on("disconnected", () => {
      // Crashed or closed: the next search starts a new one.
      if (browser !== launched) return;
      browser = undefined;
      starting = undefined;
      log("browser.gone");
    });
    const session = await launched.newBrowserCDPSession();
    const { userAgent } = await session.send("Browser.getVersion");
    await session.detach();
    log("browser.started", { version: launched.version() });
    return { browser: launched, userAgent: `${userAgent} ${userAgentName}` };
  }

  function running() {
    starting ??= start().catch((error: Error) => {
      starting = undefined;
      throw new Error(`The browser on your computer could not start: ${error.message.split("\n")[0]}`, { cause: error });
    });
    return starting;
  }

  async function closeBrowser() {
    const current = browser;
    browser = undefined;
    starting = undefined;
    await current?.close().catch(() => undefined);
  }

  function scheduleIdleClose() {
    clearTimeout(idle);
    if (closed || active) return;
    idle = setTimeout(() => void closeBrowser(), idleCloseMs);
    idle.unref?.();
  }

  async function takeSlot() {
    while (active >= maxSessions) await new Promise<void>((resolve) => waiting.push(resolve));
    clearTimeout(idle);
    active += 1;
  }

  function freeSlot() {
    active -= 1;
    waiting.shift()?.();
    scheduleIdleClose();
  }

  /** Waits for this page's turn on its site. */
  async function takeTurn(host: string) {
    const now = Date.now();
    const at = Math.max(now, nextVisit.get(host) ?? 0);
    nextVisit.set(host, at + hostGapMs);
    if (at > now) await sleep(at - now);
  }

  function guard(route: Route) {
    const request = route.request();
    const url = new URL(request.url());
    if (heavy.has(request.resourceType()) || url.protocol !== "https:" || privateHost.test(url.hostname)) return route.abort();
    return route.fallback();
  }

  async function open(source: JobSource): Promise<BoardSession> {
    if (closed) throw new Error("The program on your computer is being closed");
    const name = boardNames[source];
    const hosts = boardHosts[source];
    if (!hosts) throw new Error(`${name} is not read with the browser`);
    await takeSlot();

    let context: BrowserContext | undefined;
    let page: Page | undefined;
    let done = false;
    const stopped = () => new Error("The search was stopped");

    async function currentPage() {
      const connected = context?.browser()?.isConnected();
      if (connected && page && !page.isClosed()) return page;
      if (!context || !connected) {
        const { browser, userAgent } = await running();
        context = await browser.newContext({ ...contextSettings, userAgent });
        await prepare?.(context);
        await context.route("**/*", guard);
      }
      const opened = await context.newPage();
      opened.on("crash", () => {
        if (page === opened) page = undefined;
      });
      page = opened;
      // The search may have ended while this was being set up.
      if (done) {
        await context.close().catch(() => undefined);
        throw stopped();
      }
      return opened;
    }

    async function load(url: URL, ready: string) {
      const target = await currentPage();
      await takeTurn(url.hostname);
      if (done) throw stopped();
      const started = Date.now();
      let status = 0;
      const seeStatus = (response: Response) => {
        if (response.request().isNavigationRequest() && response.frame() === target.mainFrame()) status = response.status();
      };
      let failed = false;
      target.on("response", seeStatus);
      try {
        const response = await target.goto(url.toString(), { waitUntil: "domcontentloaded", timeout: navigationTimeoutMs });
        status = response?.status() ?? status;
      } catch (error) {
        // Chrome may still be loading its own error page, which would interrupt the next visit: start a new page.
        failed = true;
        page = undefined;
        await target.close().catch(() => undefined);
        // An error status with an empty body also fails the navigation; the status still says why.
        if (status < 400) throw error;
      } finally {
        target.off("response", seeStatus);
      }
      log("page.loaded", { source, url: url.toString(), status, ms: Date.now() - started });

      if (status === 401) throw new SiteRefusedError(`${name} requires signing in`, "signin");
      if (status === 403) throw new SiteRefusedError("HTTP 403", "blocked");
      if (status === 429 || status === 999) throw new SiteRefusedError(`HTTP ${status}`, "limited");
      if (failed) throw new Error(`HTTP ${status}`);
      const landed = new URL(target.url());
      if (landed.pathname !== url.pathname && (signInPath.test(landed.pathname) || /^(?:secure|login|accounts)\./i.test(landed.hostname))) {
        throw new SiteRefusedError(`${name} requires signing in`, "signin");
      }
      if (!hosts!.test(landed.hostname)) throw new Error(`${name} sent the visit to another site`);

      // Listings that scripts add appear after the page itself has loaded.
      const found = status < 400 && await target.waitForSelector(ready, { state: "attached", timeout: readyTimeoutMs })
        .then(() => true, () => false);
      if (!found) {
        const shown = await target.evaluate(() => `${document.title}\n${document.body?.innerText.slice(0, 3_000) ?? ""}`).catch(() => "");
        if (challenge.test(shown)) throw new SiteRefusedError(`${name} blocks automated requests (it shows a verification or block page)`, "blocked");
      }
      if (status >= 400) throw new Error(`HTTP ${status}`);
      return { page: target, url: target.url() };
    }

    return {
      async visit(address, { ready, attempts = 3 }) {
        const url = new URL(address);
        if (url.protocol !== "https:" || !hosts.test(url.hostname)) throw new Error(`${name} listed a link to another site`);
        if (!await allowed(url)) throw new SiteRefusedError(`${name} does not allow automated visits to this page (robots.txt)`, "robots");
        for (let attempt = 1; ; attempt += 1) {
          try {
            return await load(url, ready);
          } catch (error) {
            const status = Number((error as Error).message.match(/^HTTP (\d{3})/)?.[1]);
            // A refusal stays one, and a missing page stays missing. A slow or failed load, or a server error, may pass.
            if (done || attempt >= attempts || error instanceof SiteRefusedError || (status && status < 500)) throw error;
            log("page.retry", { source, url: address, attempt, error });
            await sleep(backoffMs * 2 ** (attempt - 1));
          }
        }
      },
      async loadMore(target, items) {
        for (let round = 0; round < 8 && !done; round += 1) {
          const count = await target.locator(items).count();
          await target.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
          const more = await target.waitForFunction(
            ([selector, known]) => document.querySelectorAll(selector).length > known,
            [items, count] as const,
            { timeout: scrollWaitMs },
          ).then(() => true, () => false);
          if (!more) return;
        }
      },
      async close() {
        if (done) return;
        done = true;
        await context?.close().catch(() => undefined);
        freeSlot();
      },
    };
  }

  return {
    open,
    /** Starts the browser once, so a missing install shows at startup rather than on the first search. */
    async check() {
      const { browser } = await running();
      scheduleIdleClose();
      return browser.version();
    },
    async close() {
      closed = true;
      clearTimeout(idle);
      await closeBrowser();
    },
  };
}

export type BrowserPool = ReturnType<typeof createBrowserPool>;
