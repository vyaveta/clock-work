/** The program's browser: what it sends, what it refuses, what it tries again and how it recovers. */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Browser } from "playwright-core";
import { SiteRefusedError } from "@/features/executions/components/job-scraper/boards/errors";
import { contextSettings, launchChromium, userAgentName } from "./browser";
import { fixtureSite, testPool } from "./fixtures";

const listPage = "<div class='card'>A job</div>";
const address = "https://www.shine.com/job-search/x";

const refusedWith = (reason: SiteRefusedError["reason"]) => (error: unknown) => {
  assert.ok(error instanceof SiteRefusedError, String(error));
  assert.equal(error.reason, reason);
  return true;
};

test("what the browser says about itself agrees with what it is", async () => {
  const site = fixtureSite({ [address]: listPage });
  const pool = testPool(site);
  try {
    const version = await pool.check();
    const session = await pool.open("shine");
    const { page } = await session.visit(address, { ready: ".card" });
    const seen = await page.evaluate(() => ({
      userAgent: navigator.userAgent,
      language: navigator.language,
      platform: navigator.platform,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      screen: [screen.width, screen.height],
      window: [window.innerWidth, window.innerHeight],
      webdriver: navigator.webdriver,
    }));
    const sent = site.headers[0];
    const system = process.platform === "win32" ? { agent: "Windows NT", platform: /^Win/ } : process.platform === "darwin" ? { agent: "Mac OS X", platform: /^Mac/ } : { agent: "Linux", platform: /^Linux/ };

    // Its own user agent, the installed version and this computer's system, with the app's name added.
    assert.ok(seen.userAgent.includes(`HeadlessChrome/${version.split(".")[0]}.`), seen.userAgent);
    assert.ok(seen.userAgent.includes(system.agent), seen.userAgent);
    assert.ok(seen.userAgent.endsWith(userAgentName), seen.userAgent);
    assert.equal(sent["user-agent"], seen.userAgent);
    assert.match(seen.platform, system.platform);
    assert.equal(seen.language, contextSettings.locale);
    assert.match(sent["accept-language"], /^en-IN/);
    // Chrome, like Node, reports this zone under its older name (Asia/Calcutta).
    assert.equal(seen.timeZone, new Intl.DateTimeFormat("en", { timeZone: contextSettings.timezoneId }).resolvedOptions().timeZone);
    assert.deepEqual(seen.screen, [contextSettings.screen.width, contextSettings.screen.height]);
    assert.deepEqual(seen.window, [contextSettings.viewport.width, contextSettings.viewport.height]);
    // Nothing hides that it is automated.
    assert.equal(seen.webdriver, true);
    await session.close();
  } finally {
    await pool.close();
  }
});

test("images and addresses on this computer or network are not requested", async () => {
  const site = fixtureSite({
    [address]: `<title>start</title><div class="card">A job</div>
      <img src="https://www.shine.com/logo.png">
      <script>
        Promise.allSettled(["https://192.168.1.1/a", "https://localhost/b", "https://[::1]/c", "http://www.shine.com/d"].map((url) => fetch(url, { mode: "no-cors" })))
          .then((results) => { document.title = results.map((result) => result.status).join(","); });
      </script>`,
  });
  const pool = testPool(site);
  try {
    const session = await pool.open("shine");
    const { page } = await session.visit(address, { ready: ".card" });
    await page.waitForFunction(() => document.title !== "start");
    assert.equal(await page.title(), "rejected,rejected,rejected,rejected");
    assert.deepEqual(site.requests, [address]);
    await session.close();
  } finally {
    await pool.close();
  }
});

test("a server error is tried again, up to the limit", async () => {
  const site = fixtureSite({
    [address]: [{ status: 503 }, { status: 503 }, listPage],
    "https://www.shine.com/down": { status: 500 },
  });
  const pool = testPool(site);
  try {
    const session = await pool.open("shine");
    await session.visit(address, { ready: ".card" });
    assert.equal(site.requests.filter((url) => url === address).length, 3);
    await assert.rejects(session.visit("https://www.shine.com/down", { ready: ".card" }), /HTTP 500/);
    assert.equal(site.requests.filter((url) => url.endsWith("/down")).length, 3);
    await session.close();
  } finally {
    await pool.close();
  }
});

test("a refusal, a limit, a sign-in wall or a block page is reported and never tried again", async () => {
  const site = fixtureSite({
    "https://www.shine.com/forbidden": { status: 403, body: "<title>Access Denied</title>" },
    "https://www.shine.com/limited": { status: 429 },
    "https://www.shine.com/members": "<script>history.replaceState(null, '', '/login?next=members')</script><p>Sign in</p>",
    "https://www.shine.com/challenge": "<title>Just a moment...</title><p>Verify you are human</p>",
  });
  const pool = testPool(site);
  try {
    const session = await pool.open("shine");
    await assert.rejects(session.visit("https://www.shine.com/forbidden", { ready: ".card" }), refusedWith("blocked"));
    await assert.rejects(session.visit("https://www.shine.com/limited", { ready: ".card" }), refusedWith("limited"));
    await assert.rejects(session.visit("https://www.shine.com/members", { ready: ".card" }), refusedWith("signin"));
    await assert.rejects(session.visit("https://www.shine.com/challenge", { ready: ".card" }), refusedWith("blocked"));
    assert.equal(site.requests.length, 4);
    await session.close();
  } finally {
    await pool.close();
  }
});

test("robots.txt and other sites are respected before anything is requested", async () => {
  const site = fixtureSite({});
  const pool = testPool(site, { allowed: async (url) => !url.pathname.startsWith("/private") });
  try {
    const session = await pool.open("shine");
    await assert.rejects(session.visit("https://www.shine.com/private/1", { ready: ".card" }), refusedWith("robots"));
    await assert.rejects(session.visit("https://www.example.com/jobs", { ready: ".card" }), /another site/);
    await assert.rejects(session.visit("http://www.shine.com/jobs", { ready: ".card" }), /another site/);
    assert.deepEqual(site.requests, []);
    await session.close();
  } finally {
    await pool.close();
  }
});

test("a browser that goes away is started again", async () => {
  const launched: Browser[] = [];
  const site = fixtureSite({ [address]: listPage });
  const pool = testPool(site, {
    launch: async () => {
      const browser = await launchChromium();
      launched.push(browser);
      return browser;
    },
  });
  try {
    const session = await pool.open("shine");
    await session.visit(address, { ready: ".card" });
    await launched[0].close();
    const { page } = await session.visit(address, { ready: ".card" });
    assert.equal(launched.length, 2);
    assert.equal(await page.locator(".card").count(), 1);
    await session.close();
  } finally {
    await pool.close();
  }
});

test("only so many searches run at once", async () => {
  const site = fixtureSite({});
  const pool = testPool(site, { maxSessions: 1 });
  try {
    const first = await pool.open("shine");
    let opened = false;
    const second = pool.open("internshala").then((session) => {
      opened = true;
      return session;
    });
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(opened, false);
    await first.close();
    await (await second).close();
    assert.equal(opened, true);
  } finally {
    await pool.close();
  }
});

test("pages of one site are opened with a pause between them", async () => {
  const site = fixtureSite({ [address]: listPage });
  const pool = testPool(site, { hostGapMs: 400 });
  try {
    const session = await pool.open("shine");
    const started = Date.now();
    await session.visit(address, { ready: ".card" });
    await session.visit(address, { ready: ".card" });
    assert.ok(Date.now() - started >= 400);
    await session.close();
  } finally {
    await pool.close();
  }
});

test("a closed session opens nothing more", async () => {
  const site = fixtureSite({ [address]: listPage });
  const pool = testPool(site);
  try {
    const session = await pool.open("shine");
    await session.close();
    await assert.rejects(session.visit(address, { ready: ".card" }), /stopped/);
    assert.deepEqual(site.requests, []);
  } finally {
    await pool.close();
  }
});

test("a list that loads as you scroll is read to its end", async () => {
  const site = fixtureSite({
    [address]: `<div id="list">${"<div class='card' style='height:600px'>A job</div>".repeat(3)}</div>
      <script>
        let batches = 0;
        addEventListener("scroll", () => {
          if (batches >= 2 || scrollY + innerHeight < document.body.scrollHeight - 50) return;
          batches += 1;
          setTimeout(() => document.getElementById("list").insertAdjacentHTML("beforeend", "<div class='card' style='height:600px'>More</div>".repeat(3)), 30);
        });
      </script>`,
  });
  const pool = testPool(site, { scrollWaitMs: 500 });
  try {
    const session = await pool.open("shine");
    const { page } = await session.visit(address, { ready: ".card" });
    await session.loadMore(page, ".card");
    assert.equal(await page.locator(".card").count(), 9);
    await session.close();
  } finally {
    await pool.close();
  }
});
