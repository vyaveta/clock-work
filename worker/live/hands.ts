/**
 * Pika's hands in the live browser: finding what is on a page, showing where it goes, and pressing or filling it in
 * with the same mouse and keys a person has. What Pika may do is decided in features/pika/lib/caution.ts, and asked in
 * the conversation. Here is only what holds whatever is asked: it types no passwords or card numbers, does one thing
 * at a time, and stops the moment the person does something on the page themselves.
 */
import type { CDPSession, ElementHandle, JSHandle, Page, Request } from "playwright-core";
import { readTyped, type Done, type PikaMessage, type ProgramMessage } from "@/features/live-browser/protocol";
import { outline, textOfPage, type Outline } from "./outline";

export type HandsTab = { page: Page; cdp: CDPSession; loading: boolean; /** The page can be read, even if pictures are still coming. */ parsed: boolean };
export type HandsOptions = {
  tab: () => HandsTab | undefined;
  /** A site asks something, or shows a list. Nothing on it answers until that is settled. */
  held: () => boolean;
  /** Closes a list that is open. */
  settle: () => void;
  /** Back, forward, or the same page again. False: there is no such page. */
  travel: (to: "back" | "forward" | "reload") => Promise<boolean>;
  /** Says that something new was asked for, so that Back and the like don't come after it. */
  goes: () => void;
  tell: (message: ProgramMessage) => void;
};

type Answer = Omit<Done, "t" | "id">;
type Work = { stop: AbortController; says?: string; failed?: boolean };

/** How long the cursor takes to get there, for people to see what is meant. The page moves it just as slowly. */
const WAY_MS = 300;
const CALM_MS = 120;
/** How long a page may stay empty before that is what is on it. */
const EMPTY_MS = 5_000;
const LONGEST_MS = 8_000;
/** How long a website may take to say anything at all. */
const ANSWER_MS = 15_000;
const REFUSED = new Set([401, 403, 407, 429, 503]);
/** How long to wait for what a page asked its site for, and how soon it has to ask for that to count. Some never stop asking. */
const ANSWERS_MS = 2_500;
const ASKS_MS = 1_000;

/** What a page asks its site for from now on, such as the products of a search. It says little until that has come. */
function watchAsks(page: Page) {
  const began = Date.now();
  const waiting = new Set<Request>();
  const asked = (request: Request) => {
    if (Date.now() - began < ASKS_MS && /^(document|xhr|fetch)$/.test(request.resourceType())) waiting.add(request);
  };
  const answered = (request: Request) => void waiting.delete(request);
  page.on("request", asked).on("requestfinished", answered).on("requestfailed", answered);
  return {
    waits: () => waiting.size > 0 && Date.now() - began < ANSWERS_MS,
    end: () => void page.off("request", asked).off("requestfinished", answered).off("requestfailed", answered),
  };
}

const wait = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve) => {
  const timer = setTimeout(resolve, ms);
  signal?.addEventListener("abort", () => { clearTimeout(timer); resolve(); }, { once: true });
});
const within = <T>(work: Promise<T>, ms: number) => Promise.race([work, new Promise<undefined>((resolve) => { setTimeout(() => resolve(undefined), ms).unref(); })]);

export function makeHands({ tab: activeTab, held, settle, travel, goes, tell }: HandsOptions) {
  let known: Outline | undefined;
  let work: Work | undefined;
  let turn: Promise<unknown> = Promise.resolve();

  /** Does something that a page may answer, and waits for that. */
  async function andSettle<T>({ page }: HandsTab, signal: AbortSignal, act: () => Promise<T>) {
    const asks = watchAsks(page);
    try {
      const done = await act();
      if (!signal.aborted) await quiet(signal, asks.waits);
      return done;
    } finally {
      asks.end();
    }
  }

  /** Waits until a page is there and stands still, as far as pages do. */
  async function quiet(signal: AbortSignal, waits = () => false) {
    const began = Date.now();
    let since = began;
    let last = activeTab();
    let waited = false;
    while (!signal.aborted && Date.now() - began < LONGEST_MS) {
      await wait(30, signal);
      if (held()) return;
      const tab = activeTab();
      const busy = !tab || (tab.loading && !tab.parsed) || waits();
      if (busy || tab !== last) {
        waited = true;
        last = tab;
        since = Date.now();
        continue;
      }
      if (Date.now() - since < (waited ? 120 : 250)) continue;
      // What a page does by itself after a click: a part that folds out, a cart that counts up.
      await within(tab.page.evaluate(() => new Promise<void>((done) => {
        let timer = setTimeout(done, 150);
        const watch = new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(done, 150); });
        watch.observe(document, { subtree: true, childList: true });
        setTimeout(() => { watch.disconnect(); done(); }, 1_200);
      })).catch(() => undefined), 1_500);
      if (tab === activeTab() && !(tab.loading && !tab.parsed) && !waits()) return;
      waited = true;
      since = Date.now();
    }
  }

  async function look(signal: AbortSignal, since = Date.now()): Promise<Answer> {
    const first = activeTab();
    if (!first || (first.loading && !first.parsed)) await quiet(signal);
    if (held()) return { problem: "busy" };
    const tab = activeTab();
    if (!tab) return { problem: "failed" };
    const url = tab.page.url();
    if (url === "about:blank") return { look: { url: "", title: "", controls: [] } };
    const next = await outline(tab.page.frames());
    // Some sites begin with an empty page, and fill it or go on to the real one a moment later.
    if (!next.controls.length && Date.now() - since < EMPTY_MS && !signal.aborted && await isEmpty(tab.page)) {
      next.drop();
      await wait(300, signal);
      return look(signal, since);
    }
    known?.drop();
    known = next;
    const title = await within(tab.page.title().catch(() => ""), 1_000);
    return { look: { url: url.slice(0, 4_000), title: (title ?? "").slice(0, 300), controls: next.controls } };
  }

  const isEmpty = (page: Page) => within(page.evaluate(() => (document.body?.innerText ?? "").trim().length < 40).catch(() => true), 1_000);

  /** Whether this is for the person alone. Looked at again right before typing, as a page can change what a field is. */
  const isSecret = (field: JSHandle<Element>) => field.evaluate((field) => {
    if (!(field instanceof HTMLInputElement)) return false;
    return field.type === "password" || field.type === "file" || /password|one-time-code|^cc-/.test(field.autocomplete);
  });

  /** Where to press it, on the whole page. Null when something else lies over all of it. */
  async function pointOn(target: ElementHandle<Element>) {
    const box = await target.boundingBox();
    if (!box) return null;
    const spot = await target.evaluate((target) => {
      const outer = target.getBoundingClientRect();
      const spots: [number, number][] = [];
      // A link over two lines has nothing in the middle of its box.
      for (const { left, top, width, height } of [outer, ...target.getClientRects()].slice(0, 6)) {
        for (const [across, down] of [[0.5, 0.5], [0.25, 0.5], [0.75, 0.5], [0.5, 0.25], [0.5, 0.75], [0.1, 0.5], [0.9, 0.5]]) spots.push([left + width * across, top + height * down]);
      }
      for (const [x, y] of spots) {
        if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
        let there = document.elementFromPoint(x, y);
        while (there?.shadowRoot?.elementFromPoint(x, y) && there.shadowRoot.elementFromPoint(x, y) !== there) there = there.shadowRoot.elementFromPoint(x, y);
        for (let at: Element | null = there; at; at = at.parentElement ?? (at.getRootNode() as ShadowRoot).host ?? null) {
          if (at === target || (at instanceof HTMLLabelElement && at.control === target)) return { x: x - outer.left, y: y - outer.top };
        }
        // A picture that a site lays under its link.
        if (there && target.contains(there)) return { x: x - outer.left, y: y - outer.top };
      }
      return null;
    });
    return spot && { x: box.x + spot.x, y: box.y + spot.y };
  }

  async function click({ cdp }: HandsTab, { x, y }: { x: number; y: number }) {
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    for (const type of ["mousePressed", "mouseReleased"] as const) await cdp.send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
  }
  /** A question that a click opens keeps the click itself from being answered. */
  async function until(done: Promise<unknown>) {
    let over = false;
    const ended = done.finally(() => { over = true; });
    ended.catch(() => undefined);
    for (let times = 0; times < 150 && !over && !held(); times += 1) await wait(20);
    if (over) await ended;
  }
  const key = async ({ cdp }: HandsTab, key: string, number: number, more: { modifiers?: number; commands?: string[]; text?: string } = {}) => {
    await cdp.send("Input.dispatchKeyEvent", { type: more.text ? "keyDown" : "rawKeyDown", key, code: key.length === 1 ? `Key${key.toUpperCase()}` : key, windowsVirtualKeyCode: number, unmodifiedText: more.text, ...more });
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key, code: key.length === 1 ? `Key${key.toUpperCase()}` : key, windowsVirtualKeyCode: number, modifiers: more.modifiers });
  };

  /** Brings it into view, and waits until it stands still there. */
  async function bring(target: ElementHandle<Element>, signal: AbortSignal) {
    const box = await target.boundingBox();
    const view = await target.evaluate((target) => {
      const { top, bottom, left, right } = target.getBoundingClientRect();
      return top >= 0 && left >= 0 && bottom <= innerHeight && right <= innerWidth;
    });
    if (!view || !box) await target.evaluate((target) => target.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" }));
    let last = "";
    for (let times = 0; times < 30 && !signal.aborted; times += 1) {
      const now = JSON.stringify(await target.boundingBox());
      if (now === last) break;
      last = now;
      await wait(40, signal);
    }
    return target.boundingBox();
  }

  async function touch({ ref, how, text, calm }: Extract<PikaMessage, { t: "use" }>, signal: AbortSignal): Promise<Answer> {
    const tab = activeTab();
    if (held()) return { problem: "busy" };
    if (!tab) return { problem: "gone" };
    settle();
    if (how === "enter") return enter(tab, signal);

    const found = await known?.find(ref);
    const target = found?.target.asElement();
    const element = found?.element.asElement();
    if (!found || !target || !element) return { problem: "gone" };
    if (how !== "show") {
      if (await element.evaluate((element) => element.matches(":disabled") || element.getAttribute("aria-disabled") === "true")) return { problem: "off" };
      if (how === "fill" && await isSecret(element)) return { problem: "secret" };
    }
    const box = await bring(target, signal);
    if (!box) return { problem: "gone" };
    const aim = (pressed: boolean) => tell({ t: "aim", ...box, pressed });
    aim(false);
    await wait(calm ? CALM_MS : WAY_MS, signal);
    if (signal.aborted) return { problem: "stopped" };
    if (how === "show") return {};

    if (how === "fill" && await element.evaluate((element) => element instanceof HTMLSelectElement)) return pick(tab, element as ElementHandle<HTMLSelectElement>, text, () => aim(true), signal);
    const point = await pointOn(target);
    if (!point) return { problem: await target.boundingBox() ? "covered" : "gone" };
    // The person may have pressed something meanwhile.
    if (signal.aborted) return { problem: "stopped" };
    aim(true);
    if (how === "press") {
      goes();
      await andSettle(tab, signal, () => until(click(tab, point)));
      return {};
    }
    if (await element.evaluate((element) => element instanceof HTMLInputElement && /^(date|time|month|week|datetime-local|color|range)$/.test(element.type))) {
      try {
        await (element as ElementHandle<HTMLInputElement>).fill(text, { timeout: 3_000 });
      } catch {
        return { problem: "failed" };
      }
      await quiet(signal);
      return {};
    }
    await until(click(tab, point));
    await wait(60, signal);
    // Some sites open another search field over the one that was pressed. The cursor is in that one then.
    const field = await fieldWithCursor(tab) ?? element;
    if (field === element) await element.focus();
    if (await isSecret(field)) return { problem: "secret" };
    if (signal.aborted) return { problem: "stopped" };
    await key(tab, "a", 65, { modifiers: 2, commands: ["selectAll"] });
    if (text) await tab.cdp.send("Input.insertText", { text });
    else await key(tab, "Delete", 46);
    await quiet(signal);
    return {};
  }

  async function pick(tab: HandsTab, list: ElementHandle<HTMLSelectElement>, text: string, press: () => void, signal: AbortSignal): Promise<Answer> {
    const index = await list.evaluate((list, text) => [...list.options].findIndex((option) => !option.disabled && option.text.replace(/\s+/g, " ").trim().slice(0, 79) === text.replace(/…$/, "").slice(0, 79)), text);
    if (index < 0) return { problem: "option" };
    press();
    goes();
    await andSettle(tab, signal, () => until(list.selectOption({ index }, { timeout: 3_000 })));
    return {};
  }

  /** The field that takes what is typed now, in whatever frame. */
  async function fieldWithCursor({ page }: HandsTab): Promise<ElementHandle<Element> | null> {
    for (const frame of page.frames().slice(0, 40)) {
      const field = await within(frame.evaluateHandle(() => {
        let at = document.activeElement;
        while (at?.shadowRoot?.activeElement) at = at.shadowRoot.activeElement;
        if (at instanceof HTMLTextAreaElement || (at instanceof HTMLElement && at.isContentEditable)) return at;
        return at instanceof HTMLInputElement && !/^(checkbox|radio|button|submit|reset|image|file|range|color)$/.test(at.type) ? at : null;
      }).catch(() => undefined), 500);
      const element = field?.asElement();
      if (element) return element as ElementHandle<Element>;
    }
    return null;
  }
  async function enter(tab: HandsTab, signal: AbortSignal): Promise<Answer> {
    const field = await fieldWithCursor(tab);
    if (!field) return { problem: "gone" };
    if (await isSecret(field)) return { problem: "secret" };
    const box = await field.boundingBox();
    if (box) tell({ t: "aim", ...box, pressed: true });
    if (signal.aborted) return { problem: "stopped" };
    goes();
    await andSettle(tab, signal, () => until(key(tab, "Enter", 13, { text: "\r" })));
    return {};
  }

  async function scroll(to: Extract<PikaMessage, { t: "scroll" }>["to"]): Promise<Answer> {
    const tab = activeTab();
    if (held()) return { problem: "busy" };
    if (!tab) return { problem: "gone" };
    const moved = await tab.page.evaluate((to) => {
      let box = document.scrollingElement ?? document.documentElement;
      // Some sites scroll a part of the page, and never the page itself.
      if (box.scrollHeight <= box.clientHeight + 4) {
        for (let at = document.elementFromPoint(innerWidth / 2, innerHeight / 2); at; at = at.parentElement) {
          if (at.scrollHeight > at.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(at).overflowY)) {
            box = at;
            break;
          }
        }
      }
      const end = box.scrollHeight - box.clientHeight;
      const most = box.clientHeight * 0.8;
      const next = Math.max(0, Math.min(end, to === "top" ? 0 : to === "bottom" ? end : box.scrollTop + (to === "down" ? most : -most)));
      if (Math.abs(next - box.scrollTop) < 2) return false;
      box.scrollTo({ top: next, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
      return new Promise<boolean>((done) => {
        (box === document.scrollingElement ? document : box).addEventListener("scrollend", () => done(true), { once: true });
        setTimeout(() => done(true), 1_500);
      });
    }, to);
    return { moved };
  }

  async function open(to: string, signal: AbortSignal): Promise<Answer> {
    const url = readTyped(to);
    const tab = activeTab();
    if (!url || !tab) return { problem: "failed" };
    settle();
    goes();
    /** Undefined: nothing came. The page before is still there then, so it must not pass for this one. */
    let status: number | undefined;
    let isLate = false;
    await andSettle(tab, signal, () => Promise.race([
      tab.page.goto(url, { waitUntil: "commit", timeout: ANSWER_MS }).then((response) => { status = response?.status(); }, (error: Error) => { isLate = error.name === "TimeoutError"; }),
      new Promise((resolve) => signal.addEventListener("abort", resolve, { once: true })),
    ]));
    const host = new URL(url).host.replace(/^www\./, "");
    if (isLate) {
      await tab.cdp.send("Page.stopLoading").catch(() => undefined);
      return { problem: "failed", says: `${host} doesn't answer. Some websites do that to automated browsers.` };
    }
    if (status && REFUSED.has(status)) return { problem: "failed", says: `${host} turned the browser away (error ${status}). Some websites do that to automated browsers.` };
    return {};
  }

  async function go(to: Extract<PikaMessage, { t: "travel" }>["to"], signal: AbortSignal): Promise<Answer> {
    if (held()) return { problem: "busy" };
    settle();
    const moved = await travel(to);
    if (moved) await quiet(signal);
    return { moved };
  }

  async function read(): Promise<Answer> {
    const tab = activeTab();
    if (held()) return { problem: "busy" };
    if (!tab) return { problem: "gone" };
    return { text: await within(textOfPage(tab.page.mainFrame()), 5_000) ?? "" };
  }

  return {
    /** Does one thing, after the last one, and says what came of it. */
    handle(message: PikaMessage, log: (error: unknown) => void) {
      work?.stop.abort();
      const mine: Work = { stop: new AbortController() };
      work = mine;
      const { signal } = mine.stop;
      turn = turn.then(async () => {
        let answer: Answer;
        try {
          answer = signal.aborted ? { problem: "stopped" }
            : message.t === "look" ? await look(signal)
            : message.t === "read" ? await read()
            : message.t === "scroll" ? await scroll(message.to)
            : message.t === "travel" ? await go(message.to, signal)
            : message.t === "open" ? await open(message.to, signal)
            : await touch(message, signal);
        } catch (error) {
          log(error);
          // The page went away under it: that is what pressing a link does.
          answer = /closed|destroyed|detached|not attached|navigat/i.test(String(error)) ? { problem: "gone" } : { problem: "failed" };
        }
        if (work === mine) work = undefined;
        if (signal.aborted) answer.problem = "stopped";
        else if (mine.failed) answer.problem = "failed";
        tell({ t: "done", id: message.id, ...answer, ...(mine.says ? { says: mine.says } : {}) });
      });
    },
    /** The person does something themselves, or told Pika to stop. */
    leave: () => work?.stop.abort(),
    /** Something the page would be told. While Pika is at it, that is part of what came of it. False: it isn't. */
    hears(text: string, failed: boolean) {
      if (!work) return false;
      work.says = text;
      work.failed ||= failed;
      return true;
    },
  };
}
