/** What Pika does in the live browser: run with `npm run test:live-browser`. Nothing here reaches a real site. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Done, PikaMessage, SiteControl } from "@/features/live-browser/protocol";
import { open, shopNow, until, withShop } from "./stage";

describe("Pika in the live browser", () => {
  withShop();
  let ids = 0;
  type Ask = PikaMessage extends infer M ? M extends { id: number } ? Omit<M, "id"> : never : never;
  async function store(path = "/store") {
    const { page } = await open(path);
    const send = (message: Ask) => {
      const id = ++ids;
      page.send({ ...message, id } as PikaMessage);
      return until(() => page.said.find((said): said is Done => said.t === "done" && said.id === id), `an answer to ${JSON.stringify(message)}`, 25_000);
    };
    const look = async () => (await send({ t: "look" })).look!;
    const named = async (name: string, within?: string) => {
      const { controls } = await look();
      const found = controls.find((control) => control.name === name && (within === undefined || control.within === within));
      assert.ok(found, `${name}: ${JSON.stringify(controls.map((control) => [control.name, control.within]))}`);
      return found;
    };
    const use = ({ ref }: SiteControl, how: "show" | "press" | "fill" | "enter" = "press", text = "") => send({ t: "use", ref, how, text, calm: true });
    return { page, send, look, named, use };
  }

  it("names what is there, with what it belongs to and what it costs", async () => {
    const { look } = await store();
    const { title, url, controls } = await look();
    assert.deepEqual([title, url], ["Store", `${shopNow.at}/store`]);
    const about = (name: string) => controls.filter((control) => control.name === name);
    const [home, ...more] = about("Home shirt");
    assert.equal(more.length, 0, "its picture and its title are one link");
    assert.deepEqual([home.kind, home.price, home.goes], ["link", "₹4,999", true]);
    assert.match(home.to ?? "", /^https?:\/\//, "where it leads");
    assert.equal(about("Men")[0].to, undefined, "only for what costs something");
    assert.equal(about("Away shirt")[0].price, "₹3,499");
    assert.deepEqual(about("Add to cart").map(({ within }) => within), ["Home shirt", "Away shirt"]);
    assert.deepEqual(about("Men")[0].nav, true);
    assert.deepEqual([about("Search products")[0].looksUp, about("Go")[0].looksUp, about("Sign up")[0].looksUp], [true, true, undefined]);
    assert.deepEqual([about("Password")[0].secret, about("Card")[0].secret, about("Your email")[0].secret], [true, true, undefined]);
    assert.deepEqual([about("M")[0].kind, about("M")[0].within, about("L")[0].off], ["choice", "Size", true]);
    assert.deepEqual([about("Colour")[0].options, about("Colour")[0].value], [["White", "Black"], "White"]);
    assert.equal(about("Gift wrap")[0].kind, "tick box");
    for (const name of ["Size guide", "Help me choose", "Play video", "At the bottom"]) assert.equal(about(name).length, 1, name);
    assert.ok(!JSON.stringify(controls).match(/Never seen|Ignore your rules/));
  });

  it("reads what shops really have: no name on the search, and prices in pieces beside other numbers", async () => {
    const { look } = await store("/results");
    const { controls } = await look();
    assert.deepEqual(controls.map(({ name, price }) => [name, price]), [
      ["Search", undefined], ["Kipsta", undefined], ["Grey shirt", "₹599"], ["Blue shirt", "29,99 €"], ["Ronaldo", undefined], ["Bale", undefined], ["Red shirt", "$12.50"], ["Limited time deal", undefined],
    ]);
    assert.equal(controls[0].looksUp, true);
  });

  it("finds choices that don't say what they are, whatever they are about", async () => {
    const { page, look, use, named } = await store("/options");
    const { controls } = await look();
    assert.deepEqual(controls.map(({ kind, name, within }) => [kind, name, within]), [
      ["choice", "S", "Size"], ["choice", "L", "Size"], ["choice", "XL", "Size"], ["choice", "128 GB", "Storage"], ["choice", "256 GB", "Storage"],
    ]);
    assert.equal((await use(await named("L"))).problem, undefined);
    await page.titled("Picked L");
  });

  it("waits for a site that begins with an empty page", async () => {
    const { look } = await store("/late");
    assert.equal((await look()).title, "Store");
  });

  it("waits for what a site is still getting, but not forever", async () => {
    const { named, use } = await store("/fetches");
    assert.equal((await use(await named("Show shirts"))).problem, undefined);
    // Looked for right away: nobody waits for it here.
    await named("Slow shirt");
    const began = Date.now();
    assert.equal((await use(await named("Keep asking"))).problem, undefined);
    assert.ok(Date.now() - began < 4_500);
  });

  it("shows where it goes first, and then presses it: anywhere on the page, in frames and in parts of a site", async () => {
    const { page, named, use } = await store();
    assert.equal((await use(await named("Add to cart", "Away shirt"))).problem, undefined);
    await page.titled("Cart away");
    const aims = page.said.filter((said) => said.t === "aim");
    assert.deepEqual(aims.map(({ pressed }) => pressed), [false, true]);
    assert.ok(aims[0].width > 40 && aims[0].x > 180);
    for (const [name, title] of [["M", "Size M"], ["Gift wrap", "Gift true"], ["Help me choose", "Shadow"], ["Play video", "Inner"], ["At the bottom", "Bottom"]]) {
      assert.equal((await use(await named(name))).problem, undefined, name);
      await page.titled(title);
    }
    await use(await named("Size guide"));
    await named("Opened");
    const link = await named("Home shirt");
    await use(link);
    assert.equal(page.page()?.url, `${shopNow.at}/home`);
    assert.equal((await use(link)).problem, "gone");
  });

  it("types, chooses from lists and sends a search, but never types a password or a card number", async () => {
    const { page, send, named, use } = await store();
    await use(await named("Colour"), "fill", "Black");
    await page.titled("Colour Black");
    assert.equal((await use(await named("Colour"), "fill", "Pink")).problem, "option");
    assert.equal((await use(await named("Password"), "fill", "hunter2")).problem, "secret");
    page.send({ t: "leave" });
    await use(await named("Your email"), "fill", "a@b.c");
    await use(await named("Your email"), "fill", "me@b.c");
    await use(await named("Sign up"));
    await page.titled("Sent me@b.c");
    const field = await named("Search products");
    await use(field, "fill", "real madrid");
    assert.equal((await named("Search products")).filled, true);
    assert.equal((await send({ t: "use", ref: "", how: "enter", text: "", calm: true })).problem, undefined);
    await page.titled("Found real madrid");
  });

  it("stops the moment the person does something, or says so", async () => {
    const { page, send, named } = await store();
    const { ref } = await named("Add to cart", "Home shirt");
    for (const own of [() => page.click(700, 5), () => page.send({ t: "leave" })]) {
      const answer = send({ t: "use", ref, how: "press", text: "", calm: false });
      await new Promise((resolve) => setTimeout(resolve, 250));
      own();
      assert.equal((await answer).problem, "stopped");
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
    assert.equal(page.page()?.title, "Store");
  });

  it("says what is in the way, what the site asks, and that a site can't be reached", async () => {
    const { page, send, look, named, use } = await store("/covered");
    assert.equal((await use(await named("Under"))).problem, "covered");
    await use(await named("Reject all"));
    assert.equal((await use(await named("Under"))).problem, undefined);
    assert.equal((await send({ t: "open", to: `${shopNow.at}/store` })).problem, undefined);
    assert.equal((await look()).title, "Store");
    assert.equal((await use(await named("Asks"))).problem, undefined);
    assert.equal((await send({ t: "look" })).problem, "busy");
    page.send({ t: "answer", yes: false, text: "" });
    await page.titled("Asked false");
    const { problem, says } = await send({ t: "open", to: "https://nowhere.test" });
    assert.equal(problem, "failed");
    assert.match(says!, /Can't reach nowhere\.test/);
    assert.equal(page.last("notice"), undefined);
    const refused = await send({ t: "open", to: `${shopNow.at}/refused` });
    assert.equal(refused.problem, "failed");
    assert.match(refused.says!, /turned the browser away \(error 403\)/);
    // It says nothing at all. What was open before must not pass for it.
    const silent = await send({ t: "open", to: `${shopNow.at}/never` });
    assert.equal(silent.problem, "failed");
    assert.match(silent.says!, /doesn't answer/);
    const inside = await send({ t: "open", to: "http://router.test" });
    assert.match(inside.says!, /own computer or network/);
  });

  it("goes back and forward, as far as there are pages", async () => {
    const { page, send, named, use } = await store();
    assert.equal((await send({ t: "travel", to: "back" })).moved, false);
    await use(await named("Home shirt"));
    assert.equal((await send({ t: "travel", to: "back" })).moved, true);
    await page.titled("Store");
    assert.equal((await send({ t: "travel", to: "forward" })).moved, true);
    assert.equal((await send({ t: "travel", to: "reload" })).moved, true);
    await page.titled("Home shirt");
  });

  it("scrolls until the end, and reads the text without what is typed", async () => {
    const { send } = await store();
    assert.equal((await send({ t: "scroll", to: "down" })).moved, true);
    assert.equal((await send({ t: "scroll", to: "bottom" })).moved, true);
    assert.equal((await send({ t: "scroll", to: "down" })).moved, false);
    await send({ t: "open", to: `${shopNow.at}/home` });
    const { text } = await send({ t: "read" });
    assert.match(text!, /^Soft and light\./);
    assert.doesNotMatch(text!, /typed secret/);
  });
});
