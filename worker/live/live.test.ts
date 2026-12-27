/**
 * The live browser: run with `npm run test:live-browser`. It uses a real Chromium, and a pretend shop on this
 * computer, so it never reaches a real site.
 */
import assert from "node:assert/strict";
import { connect } from "node:net";
import { describe, it } from "node:test";
import { chromium, type LaunchOptions } from "playwright-core";
import { WebSocket } from "ws";
import { CLOSED, LIVE_PROTOCOL } from "@/features/live-browser/protocol";
import { launchChromium } from "../browser";
import { scaleFor } from "./browser";
import { isPublic, startGuard } from "./guard";
import { open, seen, shopNow, start, until, visit, withShop } from "./stage";

describe("where the live browser may go", () => {
  it("knows this computer and its network from the internet", () => {
    for (const address of ["8.8.8.8", "1.1.1.1", "172.32.0.1", "192.169.0.1", "2606:4700:4700::1111", "::ffff:8.8.8.8", "64:ff9b::808:808"]) assert.ok(isPublic(address), address);
    for (const address of [
      "127.0.0.1", "127.9.9.9", "0.0.0.0", "10.0.0.5", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "224.0.0.1", "255.255.255.255",
      "::", "::1", "[::1]", "fe80::1", "fe80::1%eth0", "fd00::1", "ff02::1", "::ffff:127.0.0.1", "::ffff:c0a8:101", "64:ff9b::7f00:1", "localhost", "",
    ]) assert.ok(!isPublic(address), address);
  });

  it("refuses a name that leads inside, even as one of several addresses", async () => {
    const guard = await startGuard({ resolve: async () => [{ address: "8.8.8.8", family: 4 }, { address: "192.168.1.1", family: 4 }] });
    const ask = (first: string) => new Promise<string>((resolve) => {
      const socket = connect(Number(new URL(guard.address).port), "127.0.0.1", () => socket.write(`${first} HTTP/1.1\r\nHost: x\r\n\r\n`));
      socket.once("close", () => resolve(""));
      socket.once("data", (data) => {
        resolve(String(data).split("\r\n")[0]);
        socket.destroy();
      });
    });
    for (const first of ["CONNECT router.test:443", "CONNECT 127.0.0.1:443", "CONNECT [::1]:443", "CONNECT nonsense", "GET http://router.test/", "GET http://192.168.1.1/", "GET ftp://router.test/", "GET /"]) {
      const answer = await ask(first);
      assert.ok(answer === "" || /^HTTP\/1\.1 (?:403|502)/.test(answer), `${first}: ${answer}`);
    }
    assert.equal(guard.reached("router.test"), "inside");
    guard.close();
  });

  it("sharpens the picture only where that shows, and the computer can keep up", () => {
    assert.deepEqual([scaleFor(1, 16), scaleFor(1.25, 16), scaleFor(1.5, 16), scaleFor(2, 16), scaleFor(2, 4)], [1, 1.25, 1.5, 1.5, 1]);
  });
});

describe("who may see the live browser", () => {
  it("turns away other sites, other names for this computer, and visitors without a ticket", async () => {
    const { live, verified } = await start();
    for (const wrong of [
      { origin: "https://evil.example.com" },
      { origin: "https://clock-work.example.com.evil.com" },
      { origin: "http://clock-work.example.com" },
      { origin: "null" },
      { headers: { host: `localhost:${live.port}` } },
      { headers: { host: `evil.example.com:${live.port}` } },
      { protocols: [LIVE_PROTOCOL] },
      { protocols: ["clock-work-live.0", "ticket"] },
      { path: "/" },
    ]) {
      const { code } = await visit(live.port, wrong).over;
      assert.equal(code, 1006, JSON.stringify(wrong));
    }
    assert.deepEqual(verified, []);
    assert.equal(live.isOpen(), false);
  });

  it("opens nothing for another account, or for a ticket that was used", async () => {
    const { live } = await start({ browser: { launch: () => Promise.reject(new Error("must not open")) } });
    assert.deepEqual(await visit(live.port, { ticket: "wrong-1" }).over, { code: CLOSED.refused, why: "This computer belongs to another account." });
    const first = visit(live.port, { ticket: "once", quiet: true });
    await until(() => first.socket.readyState === WebSocket.OPEN, "in");
    assert.equal((await visit(live.port, { ticket: "once" }).over).code, CLOSED.refused);
    first.socket.close();
  });

  it("does nothing before the app has said yes", async () => {
    const yes = Promise.withResolvers<void>();
    let opened = 0;
    const { live } = await start({ verify: () => yes.promise, browser: { launch: async () => { opened += 1; throw new Error("not in this test"); } } });
    const page = visit(live.port);
    await until(() => page.socket.readyState === WebSocket.OPEN, "connected");
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(opened, 0);
    yes.resolve();
    assert.equal((await page.over).code, CLOSED.failed);
    assert.equal(opened, 1);
  });

  it("takes the next port when another program has the first", async () => {
    const { live: first } = await start();
    const { live: second } = await start({ ports: [first.port, 0] });
    assert.ok(second.port && second.port !== first.port);
    const { live: none } = await start({ ports: [first.port] });
    assert.equal(none.port, 0);
  });
});

it("never starts a browser without its sandbox", async (test) => {
  const launch = test.mock.method(chromium, "launch", async () => { throw new Error("not in this test"); });
  const { live } = await start();
  assert.equal((await visit(live.port).over).code, CLOSED.failed);
  await launchChromium().catch(() => undefined);
  assert.equal(launch.mock.callCount(), 2);
  for (const { arguments: [options] } of launch.mock.calls as unknown as { arguments: [LaunchOptions] }[]) {
    assert.equal(options.chromiumSandbox, true);
    assert.ok(!options.args?.some((arg) => /sandbox/.test(arg)));
  }
});

describe("using the live browser", () => {
  withShop();
  it("shows a page, and passes on clicks, typing and scrolling", async () => {
    const { page } = await open();
    await until(() => page.pictures.length, "a picture");
    assert.deepEqual([...page.pictures[0].subarray(0, 2)], [0xff, 0xd8]);
    page.click(100, 25);
    await page.titled("Clicked 1");
    await until(() => page.last("pointer")?.style === "pointer", "a hand");

    page.click(100, 80);
    for (const [key, number] of [["h", 72], ["i", 73]] as const) {
      page.send({ t: "key", what: "down", key, code: `Key${key.toUpperCase()}`, number, repeat: false, modifiers: 0 });
      page.send({ t: "key", what: "up", key, code: `Key${key.toUpperCase()}`, number, repeat: false, modifiers: 0 });
    }
    await page.titled("Typed hi");
    page.send({ t: "text", text: " 你好" });
    await page.titled("Typed hi 你好");
    page.send({ t: "key", what: "down", key: "a", code: "KeyA", number: 65, repeat: false, modifiers: 2 });
    page.send({ t: "copy", cut: false });
    // Copying doesn't wait in line behind typing.
    await until(() => {
      if (page.last("copied")?.text === "hi 你好") return true;
      page.send({ t: "copy", cut: false });
    }, "copied");

    for (let times = 0; times < 60; times += 1) page.send({ t: "wheel", x: 600, y: 500, dx: 0, dy: 20, modifiers: 0 });
    await page.titled("At 1200");
  });

  it("shows lists and questions, which are not in the picture", async () => {
    const { page } = await open();
    page.click(100, 140);
    const list = await until(() => page.last("choices"), "a list");
    assert.deepEqual([list.x, list.y, list.width, list.selected], [0, 160, 200, 0]);
    assert.deepEqual(list.options, [{ label: "S", disabled: false }, { label: "M", disabled: true }, { label: "L", disabled: false }]);
    page.send({ t: "choose", index: 2 });
    await page.titled("Size L");

    page.click(440, 130);
    const inner = await until(() => page.last("choices")?.options.length === 2 && page.last("choices"), "the list in a frame");
    assert.deepEqual([inner.x, inner.y], [415, 145]);
    page.send({ t: "choose", index: 1 });
    await page.titled("Frame Two");

    page.click(100, 260);
    const { text, kind } = await until(() => page.last("question"), "a question");
    assert.deepEqual([kind, text], ["confirm", "Sure?"]);
    page.send({ t: "answer", yes: true, text: "" });
    await page.titled("Said true");
    page.click(100, 320);
    await until(() => page.last("question")?.kind === "prompt", "another question");
    page.send({ t: "answer", yes: true, text: "Ben" });
    await page.titled("Named Ben");
  });

  it("shows a list on a page that is too busy to answer, and only where the person clicked on one", async () => {
    const { page } = await open("/busy");
    page.click(100, 80);
    const list = await until(() => page.last("choices"), "a list on a busy page");
    assert.equal(list.options.length, 2);
    // A site can say that a list was clicked, but not have one shown where there is none.
    page.send({ t: "choose", index: null });
    const lists = () => page.said.filter(({ t }) => t === "choices").length;
    page.click(100, 140);
    await page.titled("Claimed");
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    assert.equal(lists(), 1);
  });

  it("follows a link that opens a new tab, and comes back", async () => {
    const { page } = await open();
    page.click(100, 200);
    await page.titled("Shirt");
    assert.equal(page.page()!.back, true);
    page.send({ t: "back" });
    await page.titled("Shop");
    page.send({ t: "go", to: `${shopNow.at}/shirt` });
    await page.titled("Shirt");
    page.send({ t: "back" });
    await until(() => page.page()?.title === "Shop" && page.page()?.forward, "back");
    page.send({ t: "forward" });
    await page.titled("Shirt");
  });

  it("never reaches this computer or its network: by address, by name, by a link on, or from a page's script", async () => {
    const { page } = await open("/spy");
    await page.titled("Spy out,out,out,out");
    const port = new URL(shopNow.at).port;
    for (const address of [`http://127.0.0.1:${port}/secret`, `http://localhost:${port}/secret`, `http://router.test:${port}/secret`, `https://router.test:${port}/secret`, `${shopNow.at}/away`]) {
      const before = page.said.length;
      page.send({ t: "go", to: address });
      const notice = await until(() => page.said.slice(before).find((message) => message.t === "notice"), `a notice for ${address}`);
      assert.match(notice.text, /on your own computer or network/, address);
      // Back works from the page that says what went wrong, however soon.
      page.send({ t: "back" });
      // Long enough for the failed page to be told about, had Back been lost.
      await new Promise((resolve) => setTimeout(resolve, 300));
      await until(() => page.page()?.url === `${shopNow.at}/spy` && !page.page()?.loading, `back from ${address}`);
    }
    assert.ok(!seen.some((request) => request.includes("/secret")), seen.join("\n"));
  });

  it("gives the page exactly the size it says, also in a narrow window", async () => {
    const { page } = await open("/shirt");
    for (const [width, height, title] of [[640, 480, "640x480"], [375, 600, "500x800"]] as const) {
      page.send({ t: "size", width, height });
      await page.titled(title);
      const { width: w, height: h } = page.last("ready")!;
      assert.equal(`${w}x${h}`, title);
    }
  });

  it("says so when a site can't be reached, and downloads nothing", async () => {
    const { page } = await open();
    page.click(100, 380);
    await until(() => /download/.test(page.last("notice")?.text ?? ""), "about the download");
    page.send({ t: "go", to: "https://nowhere.test" });
    await until(() => /Can't reach nowhere\.test/.test(page.last("notice")?.text ?? ""), "about the site");
  });

  it("stays through a reload of the page, moves to another tab, and forgets everything when stopped", async () => {
    const { live, page } = await open("/cookie");
    await page.titled("Had none");
    page.socket.close();
    await page.over;
    const again = visit(live.port);
    await until(() => again.page()?.url === `${shopNow.at}/cookie`, "still there");
    again.send({ t: "reload" });
    await again.titled("Had cart=1");

    const other = visit(live.port);
    assert.equal((await again.over).code, CLOSED.replaced);
    await until(() => other.pictures.length, "a picture in the other tab");
    other.send({ t: "stop" });
    assert.equal((await other.over).code, CLOSED.stopped);
    await until(() => !live.isOpen(), "closed");

    const fresh = visit(live.port);
    await until(() => fresh.last("ready"), "ready again");
    fresh.send({ t: "go", to: `${shopNow.at}/cookie` });
    await fresh.titled("Had none");
  });

  it("closes when nobody looks or uses it", async () => {
    const { live, page } = await open("/shirt", { lingerMs: 50 });
    page.socket.close();
    await until(() => !live.isOpen(), "closed after leaving");
    const { live: unused, page: idle } = await open("/shirt", { browser: { idleMs: 700 } });
    assert.equal((await idle.over).code, CLOSED.idle);
    assert.equal(unused.isOpen(), false);
  });
});
