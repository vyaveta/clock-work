/**
 * The live browser: one hidden Chromium that the person controls from the Browser page. Its picture goes out through
 * `picture`, and what they do comes in through `handle`. It has no part in the job searches, which have a browser of
 * their own (../browser.ts). It keeps nothing: closing it forgets every cookie, cart and page.
 *
 * It says what it is, like the other one. Nothing hides that it is automated.
 */
import { cpus } from "node:os";
import { chromium, type Browser, type Dialog, type ElementHandle, type LaunchOptions, type Page } from "playwright-core";
import { CLOSED, fitSize, MAX_ON_THE_WAY, POINTERS, readTyped, type ProgramMessage, type ViewerMessage } from "@/features/live-browser/protocol";
import type { Log } from "../log";
import type { Guard } from "./guard";
import { makeHands, type HandsTab } from "./hands";

type Hello = Extract<ViewerMessage, { t: "hello" }>;
type Mouse = Extract<ViewerMessage, { t: "mouse" }>;
type Wheel = Extract<ViewerMessage, { t: "wheel" }>;
type Key = Extract<ViewerMessage, { t: "key" }>;
type Typed = Extract<ViewerMessage, { t: "text" }>;
type Input = Mouse | Wheel | Key | Typed;
type Tab = HandsTab & { frame: string; /** Set when a page could not be opened: done once the page that says so is there. */ failing?: Promise<void> };

/** Bits of `modifiers`, as Chromium counts them. */
const ALT = 1, CTRL = 2, META = 4, SHIFT = 8;
const MAX_TABS = 8;
const JPEG_QUALITY = 75;

export type LiveBrowserOptions = {
  hello: Hello;
  guard: Guard;
  tell: (message: ProgramMessage) => void;
  /** Says false when nobody is there to see it. */
  picture: (jpeg: Buffer) => boolean;
  /** It is over, for a reason other than `close`. */
  ended: (code: number, why: string) => void;
  log: Log;
  /** Closes by itself after this long without anyone doing anything. */
  idleMs?: number;
  launch?: (options: LaunchOptions) => Promise<Browser>;
};

/**
 * Sharp pictures take up to twice the work, so only for screens that show it and computers that can keep up. Never
 * sharper than the screen: that takes longer to draw, and looks softer once it is made to fit.
 */
export const scaleFor = (density: number, cores = cpus().length) => density >= 1.25 && cores >= 8 ? Math.min(density, 1.5) : 1;

/** Named so that no site has one like it. All a site can do with it is have the program look where the person clicked. */
const LIST_PRESSED = "__clockWorkListPressed";
/** How long after a click a site may still say that it was on a list. */
const LIST_MS = 5_000;

const failures: [RegExp, string][] = [
  [/ERR_CERT|ERR_SSL/, "This site's security certificate isn't right, so it was not opened."],
  [/ERR_HTTP2|ERR_EMPTY_RESPONSE|ERR_CONNECTION_(?:RESET|CLOSED)/, "This site ended the connection. Some sites refuse automated browsers, and then only your own browser can open them."],
  [/ERR_TOO_MANY_REDIRECTS/, "This site keeps sending the browser on to another page."],
  [/ERR_TIMED_OUT/, "This site took too long to answer."],
];

export async function openLiveBrowser({ hello, guard, tell, picture, ended, log, idleMs = 30 * 60_000, launch = (options) => chromium.launch(options) }: LiveBrowserOptions) {
  const scale = scaleFor(hello.density);
  let size = fitSize(hello.width, hello.height);
  let over = false;

  const browser = await launch({
    channel: "chromium",
    headless: true,
    // See launchChromium. Here any website can be opened, so it matters even more.
    chromiumSandbox: true,
    handleSIGINT: false,
    handleSIGTERM: false,
    handleSIGHUP: false,
    proxy: { server: guard.address },
    args: [
      // Set here, and not for the page alone: only then are the live pictures sharp too.
      `--force-device-scale-factor=${scale}`,
      // Calls between browsers could go around the guard.
      "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
    ],
  });
  const context = await browser.newContext({ viewport: null, acceptDownloads: false, locale: hello.language }).catch(async (error) => {
    await browser.close().catch(() => undefined);
    throw error;
  });

  /**
   * Runs in every page and frame before the site's own code. Chromium shows a drop-down list in a window of its own,
   * which is not in the picture, so it is kept from opening and the Browser page shows the list instead. Asking the
   * page before each click whether there is a list would hold up every click, by as long as the page is busy.
   */
  const watchLists = (name: string) => {
    window.addEventListener("mousedown", (event) => {
      const at = event.composedPath()[0];
      const list = at instanceof Element ? at.closest("select") : null;
      if (!event.isTrusted || event.button !== 0 || !list || list.disabled || list.multiple || list.size > 1) return;
      event.preventDefault();
      (window as unknown as Record<string, () => void>)[name]();
    }, true);
  };

  const tabs: Tab[] = [];
  const firstTab = Promise.withResolvers<void>();
  let active: Tab | undefined;
  let watching = true;

  function finish(code: number, why: string) {
    if (over) return;
    void close();
    ended(code, why);
  }
  browser.on("disconnected", () => finish(CLOSED.failed, "The browser stopped working."));

  /* The picture */

  let latest: Buffer | undefined;
  let onTheWay = 0;
  function push() {
    if (!latest || onTheWay >= MAX_ON_THE_WAY) return;
    if (picture(latest)) onTheWay += 1;
    latest = undefined;
  }
  async function film(tab: Tab) {
    await tab.cdp.send("Page.stopScreencast").catch(() => undefined);
    if (watching && tab === active) await tab.cdp.send("Page.startScreencast", { format: "jpeg", quality: JPEG_QUALITY }).catch(() => undefined);
  }

  /* Pages */

  /** Goes up with each address, Back and Forward: whatever was asked for last is where it goes. */
  let trip = 0;
  let telling: NodeJS.Timeout | undefined;
  /** What was told last, so that nothing is told twice. */
  let told = "";
  /** Says which page is open, once things have settled for a moment. */
  function tellPage() {
    clearTimeout(telling);
    telling = setTimeout(async () => {
      const tab = active;
      const history = await tab?.cdp.send("Page.getNavigationHistory").catch(() => undefined);
      if (!tab || !history || tab !== active || over) return;
      const at = history.entries[history.currentIndex];
      const before = history.entries[history.currentIndex - 1];
      const message: ProgramMessage = {
        t: "page",
        url: !at || at.url === "about:blank" ? "" : at.url.slice(0, 4_000),
        title: (at?.title ?? "").slice(0, 300),
        loading: tab.loading,
        back: (!!before && before.url !== "about:blank") || tabs.length > 1,
        forward: history.currentIndex < history.entries.length - 1,
      };
      if (JSON.stringify(message) === told) return;
      told = JSON.stringify(message);
      tell(message);
    }, 40);
  }
  // A page can change its title at any time, and Chromium doesn't say so.
  const titles = setInterval(() => { if (watching) tellPage(); }, 1_000);
  titles.unref();

  async function fit(tab: Tab) {
    const { windowId } = await tab.cdp.send("Browser.getWindowForTarget");
    await tab.cdp.send("Browser.setContentsSize", { windowId, ...size });
  }

  async function show(tab: Tab) {
    const old = active;
    active = tab;
    if (old && old !== tab) {
      settle(false);
      await old.cdp.send("Page.stopScreencast").catch(() => undefined);
    }
    await fit(tab).catch((error) => log("live.size", { error }));
    await film(tab);
    tellPage();
  }

  /** Takes a page in: the first one, and any that a site opens in a new tab, which is then shown. */
  async function adopt(page: Page) {
    // Listened to before anything is waited for, so nothing is missed.
    const tab = { page, frame: "", loading: false, parsed: false } as Tab;
    page.on("dialog", (dialog) => ask(tab, dialog));
    page.on("download", (download) => {
      void download.cancel().catch(() => undefined);
      notice("This page wanted to download a file. The live browser doesn't download anything.");
    });
    page.on("filechooser", () => notice("The live browser can't send files from your computer to a site."));
    page.on("requestfailed", (request) => {
      if (!request.isNavigationRequest() || request.frame() !== page.mainFrame()) return;
      const why = request.failure()?.errorText ?? "";
      if (/ERR_ABORTED/.test(why)) return;
      tab.failing = new Promise((resolve) => {
        tab.cdp?.once("Page.frameNavigated", () => resolve());
        setTimeout(resolve, 1_000).unref();
      });
      const host = new URL(request.url()).hostname;
      const reached = guard.reached(host);
      notice(reached === "inside"
        ? "That address is on your own computer or network. The live browser only opens public websites."
        : (reached === "nowhere" ? undefined : failures.find(([pattern]) => pattern.test(why))?.[1]) ?? `Can't reach ${host}. Check the address, and your internet connection.`, true);
    });
    page.on("crash", () => {
      notice("This page used too much and stopped working. Open it again, or try another one.");
      void page.close().catch(() => undefined);
    });
    page.on("close", () => {
      const at = tabs.indexOf(tab);
      if (at >= 0) tabs.splice(at, 1);
      if (over || active !== tab) return;
      settle(false);
      active = undefined;
      const next = tabs.at(-1);
      void (next ? show(next) : context.newPage()).catch(() => undefined);
    });
    tab.cdp = await context.newCDPSession(page);
    tab.cdp.on("Page.screencastFrame", ({ data, sessionId }) => {
      tab.cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => undefined);
      if (tab !== active) return;
      latest = Buffer.from(data, "base64");
      push();
    });
    const load = (loading: boolean) => ({ frameId }: { frameId: string }) => {
      if (frameId !== tab.frame) return;
      tab.loading = loading;
      if (loading) tab.parsed = false;
      if (tab === active) tellPage();
    };
    tab.cdp.on("Page.frameStartedLoading", load(true));
    tab.cdp.on("Page.frameStoppedLoading", load(false));
    tab.cdp.on("Page.domContentEventFired", () => { tab.parsed = true; });
    for (const event of ["Page.frameNavigated", "Page.navigatedWithinDocument", "Page.domContentEventFired"] as const) {
      tab.cdp.on(event, () => { if (tab === active) tellPage(); });
    }
    await tab.cdp.send("Page.enable");
    tab.frame = (await tab.cdp.send("Page.getFrameTree")).frameTree.frame.id;
    if (page.isClosed() || over) return;
    tabs.push(tab);
    if (tabs.length > MAX_TABS) void tabs[0].page.close().catch(() => undefined);
    await show(tab);
    firstTab.resolve();
  }
  context.on("page", (page) => void adopt(page).catch((error) => {
    log("live.tab", { error });
    // Only means something for the first one: without it there is no browser to show.
    firstTab.reject(error);
  }));

  const hands = makeHands({
    tab: () => active,
    held: () => !!question,
    settle: () => { if (list) settle(false); },
    goes: () => { trip += 1; },
    async travel(to) {
      const tab = active;
      if (!tab) return false;
      if (to !== "reload") return travel(tab, to === "back" ? -1 : 1);
      await tab.page.reload({ waitUntil: "commit", timeout: 30_000 });
      return true;
    },
    tell,
  });
  /** `failed`: what was asked for didn't happen. */
  const notice = (text: string, failed = false) => {
    if (!hands.hears(text, failed)) tell({ t: "notice", text });
  };

  /* Questions and drop-down lists: neither is in the picture, so the page shows them itself. */

  let question: { dialog: Dialog; message: ProgramMessage } | undefined;
  let list: { select: ElementHandle; message: ProgramMessage } | undefined;

  function ask(tab: Tab, dialog: Dialog) {
    const kind = dialog.type();
    // Leaving a page that asks whether to stay: the person already said where to go.
    if (kind === "beforeunload") return void dialog.accept().catch(() => undefined);
    if (tab !== active || question) return void dialog.dismiss().catch(() => undefined);
    const message: ProgramMessage = { t: "question", kind: kind as "alert" | "confirm" | "prompt", text: dialog.message().slice(0, 2_000), value: dialog.defaultValue().slice(0, 2_000) };
    question = { dialog, message };
    tell(message);
  }

  /** Answers what is open with this, or with no. */
  function settle(yes: boolean, text?: string) {
    if (question) {
      const { dialog } = question;
      question = undefined;
      void (yes ? dialog.accept(dialog.type() === "prompt" ? text : undefined) : dialog.dismiss()).catch(() => undefined);
      tell({ t: "settled" });
    }
    if (list) {
      list = undefined;
      tell({ t: "settled" });
    }
  }

  /** The drop-down list at a point, also inside frames. Undefined when there is none, or the site is too busy to say. */
  async function selectAt(page: Page, x: number, y: number) {
    let frame = page.mainFrame();
    let left = 0;
    let top = 0;
    for (let depth = 0; depth < 4; depth += 1) {
      const found = await frame.evaluateHandle(([x, y]) => {
        let element = document.elementFromPoint(x, y);
        while (element?.shadowRoot?.elementFromPoint(x, y) && element.shadowRoot.elementFromPoint(x, y) !== element) element = element.shadowRoot.elementFromPoint(x, y);
        return element?.closest("select") ?? (element instanceof HTMLIFrameElement ? element : null);
      }, [x - left, y - top]);
      const element = found.asElement() as ElementHandle<HTMLSelectElement | HTMLIFrameElement> | null;
      if (!element) return undefined;
      const inner = await element.contentFrame();
      if (inner) {
        const box = await element.boundingBox();
        if (!box) return undefined;
        const border = await element.evaluate((frame) => [frame.clientLeft, frame.clientTop]);
        left = box.x + border[0];
        top = box.y + border[1];
        frame = inner;
        continue;
      }
      const select = element as ElementHandle<HTMLSelectElement>;
      const about = await select.evaluate((select) => {
        if (select.disabled || select.multiple || select.size > 1) return null;
        const box = select.getBoundingClientRect();
        return {
          x: box.left, y: box.bottom, width: box.width, selected: select.selectedIndex,
          options: [...select.options].slice(0, 1_000).map((option) => ({ label: option.label.trim().slice(0, 200), disabled: option.disabled || (option.parentElement as HTMLOptGroupElement).disabled === true })),
        };
      });
      return about ? { select, message: { t: "choices" as const, ...about, x: about.x + left, y: about.y + top } } : undefined;
    }
    return undefined;
  }

  /* What the person does */

  const queue: Input[] = [];
  let pumping = false;
  /** Where the person clicked last. */
  let pressed: { page: Page; x: number; y: number; at: number } | undefined;
  let lastUsed = Date.now();

  /** In order, and one at a time. Moves and scrolls that pile up are joined, or the page would go on after they stop. */
  function enqueue(input: Input) {
    const last = queue.at(-1);
    if (last && input.t === "mouse" && last.t === "mouse" && input.what === "move" && last.what === "move") Object.assign(last, input);
    else if (last && input.t === "wheel" && last.t === "wheel" && input.modifiers === last.modifiers) Object.assign(last, input, { dx: last.dx + input.dx, dy: last.dy + input.dy });
    else if (queue.length < 500) queue.push(input);
    if (!pumping) void pump();
  }
  async function pump() {
    pumping = true;
    for (let input = queue.shift(); input && !over; input = queue.shift()) {
      const tab = active;
      if (tab) await perform(tab, input).catch((error) => log("live.input", { error }));
    }
    pumping = false;
  }

  async function perform({ page, cdp }: Tab, input: Input) {
    switch (input.t) {
      case "mouse": {
        const { what, x, y, button, held, clicks, modifiers } = input;
        if (what === "move") feel(page, x, y);
        if (what === "down") {
          // A click beside an open list closes it.
          if (list) settle(false);
          pressed = button === "left" ? { page, x, y, at: Date.now() } : undefined;
        }
        const type = ({ move: "mouseMoved", down: "mousePressed", up: "mouseReleased" } as const)[what];
        await cdp.send("Input.dispatchMouseEvent", { type, x, y, button, buttons: held, clickCount: clicks, modifiers });
        return;
      }
      case "wheel":
        await cdp.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: input.x, y: input.y, deltaX: input.dx, deltaY: input.dy, modifiers: input.modifiers });
        return;
      case "text":
        await cdp.send("Input.insertText", { text: input.text });
        return;
      case "key":
        await cdp.send("Input.dispatchKeyEvent", keyEvent(input));
    }
  }

  /** The person clicked on a drop-down list, says the page. Looked at again here, as a site could say so at any time. */
  async function showList(page: Page) {
    const last = pressed;
    pressed = undefined;
    if (!last || last.page !== page || page !== active?.page || Date.now() - last.at > LIST_MS) return;
    const found = await selectAt(page, last.x, last.y);
    // Clicked elsewhere, or gone to another page, in the meantime.
    if (!found || pressed || over || page !== active?.page) return;
    list = found;
    await found.select.focus().catch(() => undefined);
    if (list === found) tell(found.message);
  }

  let feeling = false;
  let pointer = "default";
  /** Finds out which mouse pointer the site wants. It can miss one, but never holds anything up. */
  function feel(page: Page, x: number, y: number) {
    if (feeling) return;
    feeling = true;
    const asked = page.evaluate(([x, y]) => {
      const element = document.elementFromPoint(x, y);
      const style = element ? getComputedStyle(element).cursor : "default";
      if (style !== "auto") return style;
      return element!.matches("input:not([type=button],[type=submit],[type=checkbox],[type=radio],[type=range]), textarea, [contenteditable]") ? "text" : "default";
    }, [x, y]).then((style) => {
      // "url(…), pointer": the last one is the usual pointer to fall back on.
      const plain = String(style).split(",").at(-1)!.trim();
      const next = POINTERS.has(plain) ? plain : "default";
      if (next === pointer || over) return;
      pointer = next;
      tell({ t: "pointer", style: next });
    }).catch(() => undefined);
    const pause = new Promise((resolve) => setTimeout(resolve, 80).unref());
    const enough = new Promise((resolve) => setTimeout(resolve, 2_000).unref());
    void Promise.all([Promise.race([asked, enough]), pause]).then(() => { feeling = false; });
  }

  async function copy({ page, cdp }: Tab, cut: boolean) {
    for (const frame of page.frames()) {
      const found = await frame.evaluate(() => {
        const field = document.activeElement;
        if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
          if (field.type === "password") return null;
          const text = field.value.slice(field.selectionStart ?? 0, field.selectionEnd ?? 0);
          if (text) return { text, editable: true };
        }
        const text = String(getSelection() ?? "");
        return text ? { text, editable: field instanceof HTMLElement && field.isContentEditable } : null;
      }).catch(() => null);
      if (!found) continue;
      tell({ t: "copied", text: found.text.slice(0, 200_000) });
      const key = { key: "Delete", code: "Delete", windowsVirtualKeyCode: 46 };
      if (cut && found.editable) for (const type of ["rawKeyDown", "keyUp"] as const) await cdp.send("Input.dispatchKeyEvent", { type, ...key });
      return;
    }
  }

  /** Chromium has no answer for a moment while it changes to another page, such as the one that says what went wrong. */
  async function historyOf({ cdp }: Tab) {
    for (let tries = 0; ; tries += 1) {
      try {
        return await cdp.send("Page.getNavigationHistory");
      } catch (error) {
        if (tries === 10 || over) throw error;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
  }

  async function travel(tab: Tab, step: -1 | 1) {
    const mine = ++trip;
    await tab.failing;
    const { currentIndex, entries } = await historyOf(tab);
    if (mine !== trip) return false;
    const entry = entries[currentIndex + step];
    if (entry && entry.url !== "about:blank") await tab.cdp.send("Page.navigateToHistoryEntry", { entryId: entry.id });
    // The first page of a tab that a site opened: back is where it was opened from.
    else if (step === -1 && tabs.length > 1) await tab.page.close();
    else return false;
    return true;
  }

  const idle = setInterval(() => {
    if (Date.now() - lastUsed > idleMs) finish(CLOSED.idle, "Nobody used the browser for a while, so it was closed.");
  }, Math.min(idleMs, 30_000));
  idle.unref();

  async function close() {
    if (over) return;
    over = true;
    clearInterval(idle);
    clearInterval(titles);
    clearTimeout(telling);
    await browser.close().catch(() => undefined);
  }

  // Until then there is nothing that an address could be opened in.
  firstTab.promise.catch(() => undefined);
  try {
    await context.exposeBinding(LIST_PRESSED, ({ page }) => void showList(page).catch((error) => log("live.list", { error })));
    await context.addInitScript(watchLists, LIST_PRESSED);
    await context.newPage();
    await firstTab.promise;
  } catch (error) {
    await close();
    throw error;
  }

  return {
    size: () => size,
    close,
    /** Someone new is looking: tells them what is there. Whatever was still on its way to the last one is forgotten. */
    welcome(hello: Hello) {
      onTheWay = 0;
      latest = undefined;
      watching = true;
      size = fitSize(hello.width, hello.height);
      pointer = "default";
      told = "";
      lastUsed = Date.now();
      tell({ t: "ready", ...size });
      if (question) tell(question.message);
      list = undefined;
      if (active) void show(active).catch(() => undefined);
    },
    handle(message: ViewerMessage) {
      if (message.t === "drawn") {
        onTheWay = Math.max(0, onTheWay - 1);
        return push();
      }
      if (message.t === "watching") {
        watching = message.on;
        if (active) void film(active);
        return;
      }
      lastUsed = Date.now();
      if (message.t === "leave") return hands.leave();
      if ("id" in message) return hands.handle(message, (error) => log("live.pika", { what: message.t, error }));
      // Whatever the person does on the page goes before what Pika is doing there. Looking around doesn't count.
      if (!(message.t === "size" || message.t === "wheel" || message.t === "copy" || (message.t === "mouse" && message.what !== "down") || (message.t === "key" && message.what === "up"))) hands.leave();
      const tab = active;
      const quiet = (work: Promise<unknown>) => void work.catch((error) => log("live.failed", { what: message.t, error }));
      switch (message.t) {
        case "size":
          size = fitSize(message.width, message.height);
          // The page moves, so a list would hang in the wrong place.
          if (list) settle(false);
          if (tab) quiet(fit(tab).then(() => tell({ t: "ready", ...size })));
          return;
        case "answer":
          return settle(message.yes, message.text);
        case "choose": {
          const picked = list?.select;
          list = undefined;
          if (picked && message.index !== null) quiet(picked.selectOption({ index: message.index }, { timeout: 3_000 }));
          return;
        }
        case "mouse":
        case "wheel":
        case "key":
        case "text":
          return enqueue(message);
      }
      if (!tab) return;
      switch (message.t) {
        case "go": {
          // Read here as well: whatever the page sends, only web addresses are opened.
          const url = readTyped(message.to);
          settle(false);
          // What goes wrong is told by "requestfailed".
          trip += 1;
          if (url) quiet(tab.page.goto(url, { waitUntil: "commit", timeout: 60_000 }));
          return;
        }
        case "back": return quiet(travel(tab, -1));
        case "forward": return quiet(travel(tab, 1));
        case "reload": return quiet(tab.page.reload({ waitUntil: "commit", timeout: 60_000 }));
        case "halt": return quiet(tab.cdp.send("Page.stopLoading"));
        case "copy": return quiet(copy(tab, message.cut));
      }
    },
  };
}
export type LiveBrowser = Awaited<ReturnType<typeof openLiveBrowser>>;

function keyEvent({ what, key, code, number, repeat, modifiers }: Key) {
  const control = modifiers & (CTRL | META);
  // With Ctrl and Alt together, some keyboards write characters such as @.
  const writes = [...key].length === 1 && (!control || (modifiers & (CTRL | ALT)) === (CTRL | ALT));
  const text = what === "up" ? undefined : key === "Enter" ? "\r" : writes ? key : undefined;
  const shortcut = control && !(modifiers & ALT) ? key.toLowerCase() : "";
  const commands = what === "up" ? [] : shortcut === "a" ? ["selectAll"] : shortcut === "z" ? [modifiers & SHIFT ? "redo" : "undo"] : shortcut === "y" ? ["redo"] : [];
  return {
    type: what === "up" ? "keyUp" as const : text ? "keyDown" as const : "rawKeyDown" as const,
    key, code, text, unmodifiedText: text, commands, modifiers, autoRepeat: repeat,
    windowsVirtualKeyCode: number, nativeVirtualKeyCode: number,
  };
}
