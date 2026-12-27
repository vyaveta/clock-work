/**
 * What is on a website, by the names a person sees: for Pika, which finds things by those. `outlinePage` runs inside
 * the page, in each of its frames, and changes nothing there. See documentation/PIKA_BROWSER.md.
 *
 * Whatever comes out of it was written by the site. It is only ever shown, compared and matched, and it can't tell Pika
 * what to do. A site can also give a button a wrong name, to a person as much as to Pika.
 */
import type { Frame, JSHandle } from "playwright-core";
import type { SiteControl } from "@/features/live-browser/protocol";

export type Outlined = Omit<SiteControl, "ref">;
type InPage = { controls: Outlined[]; elements: Element[]; targets: Element[] };

/** The most of a page. What is in view, and what isn't in a menu, comes first. */
const MOST = 300;

/** Self-contained: it can't use anything from around it. */
function outlinePage(): InPage {
  const squeeze = (text: string | null | undefined) => (text ?? "").replace(/\s+/g, " ").trim();
  const cut = (text: string, most: number) => text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text;
  const USABLE = "a[href], button, input, textarea, select, summary, [contenteditable=''], [contenteditable=true], [onclick], " +
    ["button", "link", "tab", "menuitem", "menuitemcheckbox", "menuitemradio", "option", "switch", "checkbox", "radio", "slider", "combobox", "searchbox", "textbox"].map((role) => `[role=${role}]`).join(", ");
  const HEADINGS = "h1, h2, h3, h4, h5, h6, legend, [role=heading]";
  const NAV = "nav, header, footer, [role=navigation], [role=banner], [role=contentinfo]";
  /** Passwords, codes, cards and papers. The program looks at this again before it types. */
  const SECRET = /\b(pass ?(word|code|phrase)|pin( code)?|otp|one[- ]time|cvv|cvc|security code|card (number|no)|name on card|expir(y|ation)|iban|account number|routing|sort code|upi|aadhaar|passport|ssn|social security|api key|secret|token)\b/i;
  const PRICE = /(?:₹|rs\.?|inr|usd|eur|gbp|\$|€|£|¥)\s?\d[\d.,]*|\d[\d.,]*\s?(?:₹|€|£|¥|\$|usd|eur|gbp|inr|kr|zł)(?![a-z])/i;
  /** Sums that nothing in a shop costs: "€77 million". */
  const FORTUNE = /^\s*(?:m|mn|bn|k|million|billion|trillion|crore|lakh)\b/i;

  const inside = (element: Element): Element | null => element.parentElement ?? ((element.getRootNode() as ShadowRoot).host ?? null);
  /** Also what is in the open shadow roots of web components, in the order of the page. */
  const all: Element[] = [];
  const collect = (root: Document | ShadowRoot) => {
    for (const element of root.querySelectorAll("*")) {
      if (all.length >= 20_000) return;
      all.push(element);
      if (element.shadowRoot) collect(element.shadowRoot);
    }
  };
  collect(document);

  const visible = (element: Element) => {
    const { width, height, right, bottom } = element.getBoundingClientRect();
    if (width < 2 || height < 2 || right + scrollX < 0 || bottom + scrollY < 0) return false;
    const { visibility, opacity } = getComputedStyle(element);
    return visibility === "visible" && opacity !== "0" && !element.closest("[inert], [aria-hidden=true]");
  };
  /** The words on something, line by line. Not `innerText` of a closed part, which is empty. */
  const linesOf = (element: Element) => ((element as HTMLElement).innerText ?? element.textContent ?? "").split("\n").map(squeeze).filter(Boolean);
  const firstLine = (element: Element) => {
    const lines = linesOf(element);
    return lines.find((line) => /\p{L}{2}/u.test(line)) ?? lines[0] ?? "";
  };
  const labelled = (element: Element) => {
    const root = element.getRootNode() as Document | ShadowRoot;
    const ids = element.getAttribute("aria-labelledby")?.split(/\s+/) ?? [];
    return squeeze(ids.map((id) => id && root.getElementById(id)?.textContent).join(" ")) || squeeze(element.getAttribute("aria-label"));
  };
  const labelOf = (element: Element) => (element as HTMLInputElement).labels?.[0];
  const isField = (element: Element): element is HTMLInputElement | HTMLTextAreaElement => element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement;

  const kindOf = (element: Element): Outlined["kind"] | null => {
    const role = element.getAttribute("role");
    if (element instanceof HTMLInputElement) {
      switch (element.type) {
        case "hidden": return null;
        case "file": return "file";
        case "checkbox": return role === "switch" ? "switch" : "tick box";
        case "radio": return "choice";
        case "range": return "slider";
        case "button": case "submit": case "reset": case "image": return "button";
        default: return "field";
      }
    }
    if (element instanceof HTMLTextAreaElement || (element as HTMLElement).isContentEditable || role === "searchbox" || role === "textbox") return "field";
    if (element instanceof HTMLSelectElement) return "list";
    switch (role) {
      case "tab": return "tab";
      case "menuitem": case "menuitemcheckbox": case "menuitemradio": case "option": return "menu item";
      case "radio": return "choice";
      case "switch": return "switch";
      case "checkbox": return "tick box";
      case "slider": return "slider";
      case "button": case "combobox": return "button";
      case "link": return "link";
    }
    return element instanceof HTMLAnchorElement ? "link" : "button";
  };

  const imageIn = (element: Element) => squeeze(element.querySelector("img[alt]:not([alt=''])")?.getAttribute("alt")) || squeeze(element.querySelector("svg title")?.textContent);
  const nameOf = (element: Element, kind: Outlined["kind"]) => {
    const title = squeeze(element.getAttribute("title"));
    const label = labelOf(element);
    if (["field", "list", "tick box", "choice", "switch", "slider", "file"].includes(kind)) {
      const own = !isField(element) && !(element instanceof HTMLSelectElement) && !(element as HTMLElement).isContentEditable ? firstLine(element) : "";
      return labelled(element) || (label ? firstLine(label) || labelled(label) || imageIn(label) : "") || own || (isField(element) && squeeze(element.placeholder)) || squeeze(element.getAttribute("data-placeholder")) || title ||
        (isField(element) || element instanceof HTMLSelectElement ? squeeze(element.name.replace(/[^\p{L}\p{N}]+/gu, " ")) : "");
    }
    // A card is a link with a lot on it: then it is its title.
    const heading = element.querySelector(HEADINGS);
    const said = labelled(element);
    const words = firstLine(heading ?? element);
    return said || (/\p{L}/u.test(words) ? words : "") || imageIn(element) || title || words || squeeze((element as HTMLInputElement).value) || squeeze(element.getAttribute("alt"));
  };

  const LOOKS_UP = /^(q|s|k|query|search|keyword|keywords|term|field-keywords|search_query)$/i;
  const looksUp = (field: Element) =>
    (field instanceof HTMLInputElement && /^(text|search)$/.test(field.type) || field instanceof HTMLTextAreaElement || field.getAttribute("role") === "searchbox") &&
    ((field as HTMLInputElement).type === "search" || field.getAttribute("role") === "searchbox" || LOOKS_UP.test((field as HTMLInputElement).name ?? "") || field.closest("[role=search]") !== null ||
      /^(search|find|look for|what are you looking for)\b/i.test(labelled(field) || squeeze((field as HTMLInputElement).placeholder)));

  const elements: Element[] = [];
  const targets: Element[] = [];
  const controls: Outlined[] = [];
  const has = new Set<Element>();
  /** Links to the same place with the same name: the picture of a product, and its title. */
  const twice = new Set<string>();
  /** What the links are called. */
  const linked = new Set<string>();
  const add = (element: Element, kind: Outlined["kind"]) => {
    // Shops draw their own boxes and hide the real one. Then its label is what a person presses.
    const label = kind === "choice" || kind === "tick box" || kind === "switch" ? labelOf(element) : undefined;
    const box = element.getBoundingClientRect();
    const tiny = box.width < 6 || box.height < 6 || getComputedStyle(element).opacity === "0";
    const target = tiny && label ? label : element;
    if (!visible(target)) return;
    // Shops leave the most used field without a name, as people know the magnifying glass.
    const name = cut(nameOf(element, kind) || (kind === "field" && looksUp(element) ? "Search" : ""), 90);
    if (!name) return;
    const link = element instanceof HTMLAnchorElement ? element : null;
    // A script behind it, or a place on the same page: that is a button drawn as a link.
    const goes = link !== null && /^https?:$/.test(link.protocol) && link.getAttribute("role") !== "button" && !/^#/.test(link.getAttribute("href") ?? "#") && !link.hasAttribute("onclick");
    if (goes) {
      const same = `${name.toLowerCase()} ${link.href}`;
      if (twice.has(same)) return;
      twice.add(same);
      linked.add(name.toLowerCase());
    }
    has.add(element);
    const { top, bottom, left, right } = target.getBoundingClientRect();
    const state = element.getAttribute("aria-checked") ?? element.getAttribute("aria-pressed") ?? element.getAttribute("aria-selected") ?? element.getAttribute("aria-current");
    const expanded = element.getAttribute("aria-expanded");
    const popup = element.getAttribute("aria-haspopup");
    const form = element.closest("form");
    const fields = form ? [...form.querySelectorAll("input, textarea, select")].filter((field) => (field as HTMLInputElement).type !== "hidden" && kindOf(field) !== "button") : [];
    const about = isField(element) ? `${name} ${element.name} ${element.id} ${element.placeholder}`.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ") : "";
    const control: Outlined = {
      kind, name, within: "",
      nav: element.closest(NAV) !== null || undefined,
      inView: bottom > 0 && right > 0 && top < innerHeight && left < innerWidth,
      off: element.matches(":disabled") || element.getAttribute("aria-disabled") === "true" || undefined,
      on: element instanceof HTMLInputElement && /^(checkbox|radio)$/.test(element.type) ? element.checked : state === null ? undefined : state !== "false",
      open: expanded === null ? undefined : expanded === "true",
      opens: (expanded !== null || (popup !== null && popup !== "false") || element.localName === "summary") || undefined,
      goes: goes || undefined,
      inForm: form !== null || undefined,
      submits: (element instanceof HTMLButtonElement || element instanceof HTMLInputElement) && /^(submit|image)$/.test(element.type) && form !== null || undefined,
    };
    if (kind === "field") {
      control.filled = isField(element) ? element.value.trim() !== "" : squeeze(element.textContent) !== "";
      control.secret = (isField(element) && ((element as HTMLInputElement).type === "password" || /password|one-time-code|^cc-/.test(element.autocomplete) || SECRET.test(about))) || undefined;
      control.looksUp = looksUp(element) || undefined;
    } else if (control.submits) {
      // The button of a form with nothing in it but a search field.
      control.looksUp = (fields.length > 0 && fields.every((field) => looksUp(field) || field instanceof HTMLSelectElement) && fields.some(looksUp)) || undefined;
    }
    if (element instanceof HTMLSelectElement) {
      control.value = cut(squeeze(element.selectedOptions[0]?.text), 60);
      control.options = [...element.options].slice(0, 300).filter((option) => !option.disabled).map((option) => cut(squeeze(option.text), 80)).filter(Boolean);
    }
    elements.push(element);
    targets.push(target);
    controls.push(control);
  };

  const around = (element: Element) => {
    for (let at = inside(element), up = 0; at && up < 4; at = inside(at), up += 1) if (has.has(at)) return true;
    return false;
  };
  /**
   * Boxes to pick one of, that shops draw without saying so: "S M L", "7 8 9", "128 GB 256 GB". They look alike, and
   * there is nothing else among them. That sets them apart from other short things, such as a number of ratings.
   */
  const pickedFrom = new Map<Element, string>();
  const isOption = (element: Element, words: string) => {
    if (words.length > 20 || !/[\p{L}\p{N}]/u.test(words) || !element.classList.length) return false;
    const same = `${element.localName}.${CSS.escape(element.classList[0])}`;
    let box = inside(element);
    for (let up = 0; box && up < 3; up += 1, box = inside(box)) {
      const alike = [...box.querySelectorAll(same)];
      if (alike.length < 2) continue;
      const texts = alike.map((one) => squeeze(one.textContent));
      const isAll = squeeze(box.textContent).replace(/\s/g, "").length === texts.join("").replace(/\s/g, "").length;
      if (!isAll || alike.length > 40 || new Set(texts).size !== texts.length || !texts.some((text) => text.length < 3 || /\d/.test(text))) return false;
      // What is asked stands before them: "Size".
      for (let at = inside(box), further = 0; at && further < 4; at = inside(at), further += 1) {
        const line = linesOf(at)[0];
        if (line && !texts.includes(line)) { if (line.length <= 40) pickedFrom.set(element, line.replace(/\s*:$/, "")); break; }
      }
      return true;
    }
    return false;
  };
  let styled = 0;
  for (const element of all) {
    if (controls.length >= 2_000) break;
    if (element.matches(USABLE)) {
      const kind = kindOf(element);
      // A button inside a link is the same thing twice.
      if (kind && !((kind === "button" || kind === "link") && around(element) && !(element instanceof HTMLButtonElement))) add(element, kind);
      continue;
    }
    // Many sites press on things that don't say they can be pressed. The hand over them does.
    if (styled >= 3_000 || element instanceof HTMLLabelElement || element.closest("label")) continue;
    const words = squeeze([...element.childNodes].filter((node) => node.nodeType === 3).map((node) => node.textContent).join(" "));
    // Parts of a card that can be pressed as a whole: its stars, its price, its title once more.
    if (words && words.length <= 20 && !around(element) && getComputedStyle(element).cursor === "pointer" && isOption(element, words)) {
      add(element, "choice");
      continue;
    }
    if (!/\p{L}{2}/u.test(words) || words.length > 60 || (PRICE.test(words) && words.length < 20) || linked.has(words.toLowerCase())) continue;
    styled += 1;
    if (getComputedStyle(element).cursor === "pointer" && !around(element)) add(element, "button");
  }

  /* What each belongs to, where there are several with the same name, and what it costs. */

  const priceIn = (box: Element) => {
    const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    const pieces: string[] = [];
    for (let left = 80; left && walker.nextNode(); left -= 1) {
      const parent = walker.currentNode.parentElement;
      const text = walker.currentNode.textContent ?? "";
      if (!text.trim() || !parent || parent.closest("script, style, del, s, strike")) continue;
      // The old price, crossed out.
      if (/\d/.test(text)) {
        let crossed = false;
        for (let at: Element | null = parent, up = 0; at && up < 3; at = at.parentElement, up += 1) crossed ||= getComputedStyle(at).textDecorationLine.includes("line-through");
        if (crossed) continue;
      }
      pieces.push(text);
    }
    // One price can be in pieces: "₹", "4,999". What else stands beside it isn't part of it, such as "+2" colours.
    // The euro mostly comes after its number, and the others before it.
    const text = pieces.map(squeeze).join(" | ")
      .replace(/(^|\| )(₹|Rs\.?|INR|\$|£|¥) \| (?=\d)/gi, "$1$2")
      .replace(/(\d) \| (€|zł|kr)(?= \||$)/g, "$1 $2")
      .replace(/(^|\| )€ \| (?=\d)/g, "$1€");
    const found = PRICE.exec(text);
    return found && !FORTUNE.test(text.slice(found.index + found[0].length)) ? found[0].replace(/[.,]+$/, "") : undefined;
  };
  /** Where the price of each was found. */
  const costs = new Map<number, Element>();
  /** To how many places it goes. A product has a few links of its own, and a list has many. */
  const placesIn = (box: Element) => new Set([...box.querySelectorAll<HTMLAnchorElement>("a[href]")].map((link) => link.href)).size;
  // Where the price is a link of its own, it says what the thing is that it goes to with its name.
  const isPrice = (name: string) => PRICE.test(name) && !/\p{L}{4}/u.test(name);
  const placeOf = (index: number) => (elements[index] as HTMLAnchorElement).href.replace(/\/ref=[^/?]*/, "").replace(/#.*$/, "");
  const things = new Map<string, number>();
  controls.forEach((control, index) => {
    if (control.goes && !isPrice(control.name) && !things.has(placeOf(index))) things.set(placeOf(index), index);
  });
  const prices = controls.flatMap(({ goes, name }, index) => {
    const thing = goes && isPrice(name) ? things.get(placeOf(index)) : undefined;
    if (thing === undefined) return [];
    controls[thing].price ??= PRICE.exec(name)![0];
    return [index];
  });
  /** These prices are known to belong to something, so nothing else around them gets those. */
  const sure = prices.map((index) => elements[index]);
  for (const index of prices.reverse()) for (const list of [controls, elements, targets]) list.splice(index, 1);
  const places = new Map<string, number[]>();
  controls.forEach((control, index) => {
    const key = control.name.toLowerCase();
    places.set(key, [...(places.get(key) ?? []), index]);
  });
  controls.forEach((control, index) => {
    const element = elements[index];
    const twins = places.get(control.name.toLowerCase())!;
    if (twins.length > 1 && twins.length <= 100) {
      let box = element;
      for (let next = inside(box); next && next !== document.body && !twins.some((at) => at !== index && next!.contains(elements[at])); next = inside(next)) box = next;
      const title = [...box.querySelectorAll(HEADINGS)].find((heading) => !element.contains(heading) && visible(heading));
      const line = (title && firstLine(title)) || linesOf(box).find((text) => /\p{L}{2}/u.test(text) && cut(text, 90) !== control.name) || labelled(box) || (box === element ? "" : imageIn(box));
      if (line && cut(line, 90).toLowerCase() !== control.name.toLowerCase()) control.within = cut(line, 60);
    }
    if (control.nav || !control.goes || control.price || isPrice(control.name)) return;
    // A link in a sentence costs nothing: the price there is about something else.
    const beside = [...(inside(element)?.childNodes ?? [])].filter((node) => node.nodeType === 3).map((node) => node.textContent).join(" ");
    if (squeeze(beside).length > 40) return;
    let box: Element | null = element;
    for (let up = 0; box && up < 6 && (box.textContent?.length ?? 0) < 700 && placesIn(box) <= 4; box = inside(box), up += 1) {
      const price = priceIn(box);
      if (!price) continue;
      control.price = price;
      costs.set(index, box);
      break;
    }
  });
  for (const [index, box] of costs) {
    const isOther = [...costs].some(([other, inner]) => other !== index && (inner === box
      // One product, with links to its maker or its ratings too. Its own name is the longest.
      ? controls[other].name.length > controls[index].name.length
      // In a short list, one without a price would get that of its neighbour.
      : box.contains(inner)));
    if (isOther || sure.some((element) => box.contains(element))) delete controls[index].price;
  }
  // A choice belongs to its question: "M", under "Size".
  controls.forEach((control, index) => {
    if (control.kind !== "choice" || control.within) return;
    const asked = pickedFrom.get(elements[index]);
    if (asked) control.within = asked;
    const box = elements[index].closest("[role=radiogroup], fieldset, [role=group]");
    const name = box && (labelled(box) || squeeze(box.querySelector("legend")?.textContent));
    if (name) control.within = cut(name, 60);
  });
  controls.forEach((control, index) => {
    if (control.price && control.goes) control.to = (elements[index] as HTMLAnchorElement).href.slice(0, 2_000);
  });
  return { controls, elements, targets };
}

/**
 * Runs a function of this file in a page. Some tools that run TypeScript put calls to a helper called `__name` in
 * functions, and a page doesn't have that.
 */
const inPage = <T>(frame: Frame, work: () => T) => frame.evaluateHandle(`(() => { const __name = (value) => value; return (${work.toString()})(); })()`) as Promise<JSHandle<T>>;

const soon = <T>(work: Promise<T>, ms: number) => {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([work, new Promise<undefined>((resolve) => { timer = setTimeout(() => resolve(undefined), ms); })]).finally(() => clearTimeout(timer));
};

export type Outline = {
  controls: SiteControl[];
  /** The element that has this ref, and the one to press for it. Null when it is no longer there. */
  find: (ref: string) => Promise<{ element: JSHandle<Element>; target: JSHandle<Element>; frame: Frame } | null>;
  drop: () => void;
};

let turns = 0;

/** Everything in a page and its frames that can be used. */
export async function outline(frames: Frame[]): Promise<Outline> {
  const turn = `${(turns += 1)}`;
  const [main, ...others] = frames;
  /** Frames that show something. The rest count visitors, and there can be dozens. */
  const shown = (await Promise.all(others.slice(0, 40).map(async (frame) => {
    const element = await soon(frame.frameElement().catch(() => undefined), 500);
    const box = element && await soon(element.boundingBox().catch(() => null), 500);
    return box && box.width >= 80 && box.height >= 30 ? [frame] : [];
  }))).flat().slice(0, 8);
  const parts = await Promise.all([main, ...shown].map(async (frame) => {
    const handle = await soon(inPage(frame, outlinePage).catch(() => undefined), frame === main ? 5_000 : 1_500);
    if (!handle) return null;
    const controls = await handle.evaluate((all) => all.controls).catch((): Outlined[] => []);
    return { frame, handle, controls };
  }));

  const every = parts.flatMap((part, at) => part ? part.controls.map((control, index) => ({ control, ref: `${turn}.${at}.${index}` })) : []);
  /** The lower, the more it is worth telling about. */
  const worth = ({ inView, nav, price, kind, looksUp }: Outlined) => (looksUp ? -4 : 0) + (inView ? 0 : 2) + (nav ? 3 : 0) - (price || kind === "field" || kind === "list" ? 1 : 0);
  const kept = every.length <= MOST ? every : every.map((one, order) => ({ ...one, order })).sort((a, b) => worth(a.control) - worth(b.control) || a.order - b.order).slice(0, MOST).sort((a, b) => a.order - b.order);

  return {
    controls: kept.map(({ control, ref }) => ({ ref, ...control })),
    async find(ref) {
      const [of, at, index] = ref.split(".");
      const part = of === turn ? parts[Number(at)] : null;
      if (!part) return null;
      try {
        const get = async (what: "elements" | "targets") => {
          const element = (await part.handle.evaluateHandle((all, [what, index]) => {
            const element = all[what as "elements"][index as number];
            return element?.isConnected ? element : null;
          }, [what, Number(index)] as const)).asElement();
          return element as JSHandle<Element> | null;
        };
        const [element, target] = await Promise.all([get("elements"), get("targets")]);
        return element && target ? { element, target, frame: part.frame } : null;
      } catch {
        return null;
      }
    },
    drop() {
      for (const part of parts) void part?.handle.dispose().catch(() => undefined);
    },
  };
}

/** The text of the page as it is seen: its main part, where it says which that is. Never what is typed in fields. */
export const textOfPage = (frame: Frame) => frame.evaluate(() => {
  const main = document.querySelector<HTMLElement>("main, [role=main], article")?.innerText ?? "";
  const text = main.trim().length > 200 ? main : document.body?.innerText ?? "";
  return text.replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim().slice(0, 20_000);
});
