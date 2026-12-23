import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { after, before, describe, it } from "node:test";
import sharp from "sharp";
import { describeImageCard, imageCardProblem, previewCard, toImageCardData } from "@/features/executions/components/image-card/config";
import { publicNodeData } from "@/features/explore/server/public-data";
import { getUpstreamVariables } from "@/lib/workflow-variables";
import { CardError, DEFAULT_CARD, MAX_ITEMS, SHAPES, cardAlt, listItems, plainWords, prepareCard, shortened, unsupportedScript, withoutQuoteMarks, type Card } from "./lib/card";
import { contrast, isLighter } from "./lib/colors";
import { THEMES } from "./lib/themes";
import { drawCard } from "./server/draw";
import { withDrawableEmoji } from "./server/emoji";
import { CardFetchError, loadFonts } from "./server/fonts";
import { fitText, measure, readMetrics } from "./server/fit";
import { loadSharp } from "./server/image-library";
import { CardLinkError, cardLink, readCardLink } from "./server/link";
import { CardPhotoError } from "./server/photo";

/** The font that comes with Next, so nothing here needs the internet. It has no Greek; the other one, from the PDF reader, does. */
const GEIST = readFileSync("node_modules/next/dist/compiled/@vercel/og/Geist-Regular.ttf");
const WITH_GREEK = readFileSync("node_modules/pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf");
const fontFile = (file = GEIST) => new Uint8Array(file).buffer;
const font = readMetrics(fontFile());

const card = (changes: Partial<Card>): Card => ({ ...DEFAULT_CARD, title: "Hello", ...changes });
const failure = (work: () => unknown) => {
    try {
        work();
    } catch (error) {
        if (error instanceof CardError) return error;
        throw error;
    }
    return assert.fail("It should not have worked.");
};

describe("the words of a card", () => {
    it("takes off Markdown and keeps the words", () => {
        assert.equal(plainWords("## **Five** habits\n\n> that *save* you `time`, see [the post](https://a.com/x_(1))"), "Five habits\nthat save you time, see the post");
        assert.equal(plainWords("snake_case and 2 * 3 * 4 stay, 5 > 3 too"), "snake_case and 2 * 3 * 4 stay, 5 > 3 too");
    });

    it("cleans up spaces and characters that can't be seen", () => {
        assert.equal(plainWords("\ufeffa\u200b  b\u00a0\tc \r\n\r\n  d"), "a b c\nd");
        assert.equal(plainWords("Cafe\u0301"), "Café");
        // The parts of one emoji are joined by a character that can't be seen: it stays.
        assert.equal(plainWords("👩🏽‍💻"), "👩🏽‍💻");
    });

    it("makes plain letters of the ones that only look bold, and drops a bullet copied from Word", () => {
        assert.equal(plainWords("𝗕𝗼𝗹𝗱 𝘢𝘯𝘥 𝓢𝓬𝓻𝓲𝓹𝓽 𝟭𝟮𝟯"), "Bold and Script 123");
        assert.equal(plainWords("\uf0b7\tFirst point\n\uf0b7\tSecond"), "First point\nSecond");
    });

    it("reads the items of a list, whatever is in front of them", () => {
        assert.deepEqual(listItems("- one\n* two\n3. three\n(4) four\n• five\n2026 is a year\n\n"), ["one", "two", "three", "four", "five", "2026 is a year"]);
    });

    it("takes off the quote marks around a quote, not the ones in it", () => {
        assert.equal(withoutQuoteMarks("“Stay hungry.”"), "Stay hungry.");
        assert.equal(withoutQuoteMarks('"Yes," he said, "or no."'), '"Yes," he said, "or no."');
        assert.equal(prepareCard(card({ layout: "quote", title: '"Now."', text: "— Me" })).card.text, "Me");
    });

    it("cuts at a word", () => {
        assert.equal(shortened("one two three", 13), "one two three");
        assert.equal(shortened("one two three four", 13), "one two…");
        assert.equal([...shortened("x".repeat(50), 10)].length, 10);
    });

    it("cuts what supports the words, and refuses main words that don't fit", () => {
        const made = prepareCard(card({ text: "word ".repeat(200), label: "New" }));
        assert.ok([...made.card.text].length <= 320 && made.card.text.endsWith("…"));
        assert.deepEqual(made.shortened, ["The sentence under the headline was cut to 320 characters."]);
        const refused = failure(() => prepareCard(card({ title: "x".repeat(300) })));
        assert.equal(refused.field, "title");
        assert.match(refused.message, /The headline is 300 characters long\. A card has room for 220\./);
    });

    it("keeps the first items of a list that is too long", () => {
        const made = prepareCard(card({ layout: "list", text: Array.from({ length: 13 }, (_, index) => `- item ${index + 1}`).join("\n") }));
        assert.equal(made.card.text.split("\n").length, MAX_ITEMS);
        assert.deepEqual(made.shortened, ["Only the first 10 of 13 items are on the card."]);
    });

    it("says what is missing", () => {
        assert.equal(failure(() => prepareCard(card({ title: " \n" }))).message, "The headline is empty.");
        assert.equal(failure(() => prepareCard(card({ layout: "list", text: "" }))).field, "text");
        assert.equal(failure(() => prepareCard(card({ layout: "photo" }))).field, "photo");
        assert.equal(prepareCard(card({ layout: "photo", title: "" }), { photoLater: true }).card.title, "");
    });

    it("refuses writing it would draw wrong", () => {
        assert.equal(unsupportedScript("Hello مرحبا"), "Arabic");
        assert.match(failure(() => prepareCard(card({ title: "नमस्ते" }))).message, /Devanagari/);
        // Its marks go on top of each other, which the drawing can't do.
        assert.equal(failure(() => prepareCard(card({ text: "ซื้อที่นี่" }))).message, "The sentence under the headline is in Thai, which cards can't draw correctly yet.");
        assert.equal(unsupportedScript("ᏣᎳᎩ"), "another alphabet");
        assert.equal(unsupportedScript("Привет, Γειά, Đường, こんにちは, 안녕, 你好, გამარჯობა, Բարև, ሰላም, ₹500 ½ ① → 🚀"), null);
    });

    it("leaves out accents that have no letter of their own, and says so", () => {
        const { card: made, shortened } = prepareCard(card({ title: "За\u0301мок, Cafe\u0301" }));
        assert.equal(made.title, "Замок, Café");
        assert.deepEqual(shortened, ["Some accents in the headline can't be drawn and were left out."]);
    });

    it("leaves out what the layout has no room for", () => {
        assert.equal(prepareCard(card({ layout: "quote", label: "NEW" })).card.label, "");
    });

    it("describes the picture for people who can't see it", () => {
        assert.equal(cardAlt(card({ layout: "quote", title: "Now.", text: "Me" })), "“Now.” Me");
        assert.equal(cardAlt(card({ layout: "number", title: "87%", text: "of readers", label: "This week" })), "This week: 87% of readers");
        assert.equal(cardAlt(card({ layout: "list", title: "Do", text: "a\nb" })), "Do: a; b");
        assert.equal(cardAlt(card({ title: "Five habits!", text: "Small ones.", label: "New" })), "New. Five habits! Small ones.");
    });
});

describe("making words fit", () => {
    const box = { font, width: 900, height: 700, max: 140, min: 20, leading: 1.2 };
    const text = (fitted: ReturnType<typeof fitText>) => fitted.paragraphs.map((lines) => lines.map((line) => line.text));

    it("reads the widths of letters from the font", () => {
        assert.ok(measure("iii", font) < measure("WWW", font));
        assert.equal(font.widthOf(0x6728), null, "the font has no 木");
        assert.equal(measure("木", font), 1);
        assert.equal(measure("👩🏽‍💻", font), 1, "an emoji of several parts is one picture");
    });

    it("never goes over its room, and loses no words", () => {
        for (const words of ["Go.", "Five habits that quietly save you an hour a day", "word ".repeat(120).trim(), "Donaudampfschifffahrtsgesellschaftskapitän ".repeat(4).trim(), "First line\nSecond line that is longer"]) {
            const fitted = fitText(words, box);
            assert.ok(fitted.height <= box.height + 1, `${words.slice(0, 20)}: ${fitted.height} high`);
            assert.ok(fitted.width <= box.width + 1, `${words.slice(0, 20)}: ${fitted.width} wide`);
            assert.equal(text(fitted).flat().join("").replace(/\s/g, ""), words.replace(/\s/g, ""));
        }
    });

    it("makes a short text as large as it may be", () => {
        assert.equal(fitText("Go.", box).size, 140);
        assert.ok(fitText("word ".repeat(120).trim(), box).size < 60);
    });

    it("leaves no word alone on the last line", () => {
        const [lines] = text(fitText("Check every link and every name", { ...box, max: 70, width: 900 }));
        assert.equal(lines.length, 2);
        assert.ok(lines[1].split(" ").length > 1, lines.join(" / "));
    });

    it("breaks a word only when it is wider than a line", () => {
        const [lines] = text(fitText("x".repeat(200), { ...box, max: 60 }));
        assert.ok(lines.length > 1);
        assert.equal(lines.join(""), "x".repeat(200));
        assert.equal(fitText("a b c", { ...box, maxLines: 1 }).paragraphs[0].length, 1);
    });

    it("breaks Japanese between letters, but not before a full stop, and Korean at spaces", () => {
        const [japanese] = text(fitText("木を植えるのに一番良い時期は二十年前だった。次に良い時期は今だ。", box));
        assert.ok(japanese.length > 1);
        assert.ok(japanese.every((line) => !/^[。、っ]/.test(line)), japanese.join(" / "));
        const [korean] = text(fitText("하루에 한 시간을 아껴 주는 다섯 가지 습관", box));
        assert.equal(korean.join(" "), "하루에 한 시간을 아껴 주는 다섯 가지 습관");
    });
});

describe("the looks", () => {
    it("can all be read", () => {
        for (const { label, colors, ...theme } of THEMES) {
            for (const background of [colors.background, "background2" in theme ? theme.background2 : colors.background]) {
                assert.ok(contrast(colors.text, background) >= 4, `${label}: text on ${background}`);
                assert.ok(contrast(colors.accent, background) >= 3, `${label}: accent on ${background}`);
            }
        }
        assert.equal(Math.round(contrast("#000000", "#ffffff")), 21);
        assert.ok(isLighter("#ffffff", "#ffd21f"));
    });
});

describe("a card's address", () => {
    const original = { ...process.env };
    before(() => {
        process.env.NEXT_PUBLIC_APP_URL = "https://clock.example.com/";
        process.env.CREDENTIAL_ENCRYPTION_KEY = "a-key-for-tests";
    });
    after(() => {
        process.env = original;
    });

    const full = prepareCard(card({ layout: "list", shape: "story", theme: "forest", title: "Ünï “code” 🚀", text: "a\nb", label: "New", footer: "@me", photo: "https://a.com/b.jpg?x=1&y=2", photoFit: "whole", colors: { background: "#000000", text: "#ffffff", accent: "#ff0000" } })).card;

    it("holds the whole card", () => {
        const { code, name, url } = cardLink(full);
        assert.equal(url, `https://clock.example.com/api/cards/${code}/${url.split("/").at(-2)}/${name}`);
        assert.equal(name, "uni-code.jpg");
        assert.deepEqual(readCardLink(code, url.split("/").at(-2)!), full);
    });

    it("gives nothing when it was changed or made with another key", () => {
        const { code, url } = cardLink(full);
        const signature = url.split("/").at(-2)!;
        assert.equal(readCardLink(`${code.slice(0, -1)}${code.endsWith("A") ? "B" : "A"}`, signature), null);
        assert.equal(readCardLink(code, `${signature.slice(0, -1)}`), null);
        assert.equal(readCardLink(cardLink(card({ title: "Other" })).code, signature), null);
        process.env.CREDENTIAL_ENCRYPTION_KEY = "another-key";
        assert.equal(readCardLink(code, signature), null);
        process.env.CREDENTIAL_ENCRYPTION_KEY = "a-key-for-tests";
    });

    it("stays short enough for every service, or says why it can't", () => {
        const words = "The credit belongs to the man who is actually in the arena, whose face is marred by dust and sweat. ".repeat(5).trim();
        assert.ok(cardLink(prepareCard(card({ layout: "quote", title: words })).card).url.length < 2_048);
        const random = Array.from({ length: 980 }, (_, index) => ((index * 7919) % 36).toString(36)).join("").split("").sort(() => 0.5 - Math.random()).join("");
        const long = Array.from({ length: 1_000 }, () => String.fromCharCode(0x4e00 + Math.floor(Math.random() * 5_000))).join("");
        assert.throws(() => cardLink(card({ layout: "list", text: long })), CardLinkError);
        assert.throws(() => cardLink(card({ layout: "list", text: long, photo: `https://a.com/${random}` })), /The picture's own link is very long/);
    });

    it("needs to know where the app runs", () => {
        process.env.NEXT_PUBLIC_APP_URL = "";
        assert.throws(() => cardLink(full), /NEXT_PUBLIC_APP_URL/);
        process.env.NEXT_PUBLIC_APP_URL = "https://clock.example.com/";
    });
});

describe("drawing", () => {
    const real = globalThis.fetch;
    /** Google Fonts and the emoji set, from what is on this computer. */
    const offline = (answer: (url: string) => Response | null) => {
        globalThis.fetch = async (input) => {
            const found = answer(String(input));
            if (!found) throw new TypeError("fetch failed");
            return found;
        };
    };
    const known = (url: string) =>
        url.startsWith("https://fonts.googleapis.com/") ? new Response("src: url(https://fonts.gstatic.com/geist.ttf) format('truetype')")
            : url.startsWith("https://fonts.gstatic.com/") ? new Response(fontFile())
                : url.endsWith("/1fae8.svg") ? new Response(null, { status: 404 })
                    : url.endsWith(".svg") ? new Response('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><circle cx="18" cy="18" r="18"/></svg>')
                        : null;
    after(() => {
        globalThis.fetch = real;
    });

    it("still makes a card when no font can be had, and says it is not the full one", async () => {
        offline(() => null);
        const drawn = await drawCard(prepareCard(card({ title: "No internet", theme: "plain" })).card);
        assert.equal(drawn.complete, false);
        assert.equal((await sharp(drawn.jpeg).metadata()).format, "jpeg");
    });

    it("draws every layout in every shape as a JPEG of the right size", async () => {
        offline(known);
        const words: Partial<Card>[] = [
            { layout: "headline", title: "Five habits that save you an hour", text: "Small ones.", label: "New", footer: "@me" },
            { layout: "quote", title: "Stay hungry.", text: "Me", footer: "@me" },
            { layout: "number", title: "87%", text: "of readers" },
            { layout: "list", title: "Do", text: "one\ntwo\nthree" },
        ];
        for (const shape of Object.keys(SHAPES) as Card["shape"][]) {
            for (const [index, one] of words.entries()) {
                const drawn = await drawCard(prepareCard(card({ ...one, shape, theme: THEMES[(index + shape.length) % THEMES.length].id })).card);
                const { width, height, format } = await sharp(drawn.jpeg).metadata();
                assert.deepEqual({ width, height, format, complete: drawn.complete }, { width: SHAPES[shape].width, height: SHAPES[shape].height, format: "jpeg", complete: true }, `${one.layout} ${shape}`);
            }
        }
    });

    it("draws the words: another text gives another picture, the same one the same", async () => {
        offline(known);
        const draw = async (title: string) => (await drawCard(prepareCard(card({ title, theme: "plain", shape: "wide" })).card)).jpeg;
        const [one, again, other] = [await draw("One"), await draw("One"), await draw("Two")];
        assert.ok(one.equals(again));
        assert.ok(!one.equals(other));
    });

    it("uses the person's own colours", async () => {
        offline(known);
        const { jpeg } = await drawCard(prepareCard(card({ theme: "plain", shape: "wide", colors: { background: "#1d4ed8", text: "#ffffff", accent: "#fde047" } })).card);
        const [red, green, blue] = await sharp(jpeg).extract({ left: 1_100, top: 500, width: 1, height: 1 }).raw().toBuffer();
        assert.ok(Math.abs(red - 0x1d) < 6 && Math.abs(green - 0x4e) < 6 && Math.abs(blue - 0xd8) < 6, `${red} ${green} ${blue}`);
    });

    describe("letters the look's font does not have", () => {
        /** Every look has a font without Greek, and the stand-in has it. No other font has any letter asked for. */
        const fonts = (url: string) => {
            if (url.startsWith("https://fonts.googleapis.com/")) return new Response(`src: url(https://fonts.gstatic.com/${url.includes("&text=") ? "none" : url.includes("family=Inter") ? "greek" : "geist"}.ttf) format('truetype')`);
            if (url.endsWith("/none.ttf")) return new Response(null, { status: 400 });
            return url.startsWith("https://fonts.gstatic.com/") ? new Response(fontFile(url.endsWith("/greek.ttf") ? WITH_GREEK : GEIST)) : null;
        };
        // A weight of its own, because fonts are kept once they are loaded.
        const load = async (text: string, weight = 610) => {
            const { fonts, lacking, complete } = await loadFonts(text, { family: "Look", weight }, weight);
            return { fonts: fonts.map(({ name }) => name), lacking: [...lacking].join(""), complete };
        };

        it("puts the whole text in the stand-in rather than one word in two fonts", async () => {
            offline(fonts);
            assert.deepEqual(await load("Five habits"), { fonts: ["Look 610"], lacking: "", complete: true });
            assert.deepEqual(await load("Πέντε habits"), { fonts: ["Inter 610", "Look 610"], lacking: "", complete: true });
            // A sign on its own may come from another font.
            assert.deepEqual(await load("Music ♪"), { fonts: ["Look 610", "Inter 610"], lacking: "", complete: true });
        });

        it("leaves out a sign that no font has, and refuses such a letter, number or currency: the card would say something else", async () => {
            offline(fonts);
            assert.deepEqual(await load("Go 木 ⟿"), { fonts: ["Look 610"], lacking: "⟿木", complete: true });
            const theme = "poster";
            assert.ok((await drawCard(prepareCard(card({ title: "Go ⟿ on", theme })).card)).jpeg.equals((await drawCard(prepareCard(card({ title: "Go on", theme })).card)).jpeg));
            for (const needed of ["木", "㊿", "₿"]) {
                await assert.rejects(drawCard(prepareCard(card({ title: `Go ${needed}`, theme })).card), (error) => error instanceof CardError && error.message === `The headline has a character that can't be drawn: ${needed}`, needed);
            }
            await assert.rejects(drawCard(prepareCard(card({ title: "⟿", theme })).card), (error) => error instanceof CardError && error.field === "title");
        });

        it("draws no boxes when letters can't be fetched right now", async () => {
            offline((url) => (url.includes("&text=") ? null : fonts(url)));
            await assert.rejects(load("東京"), CardFetchError);
            assert.deepEqual(await load("Go ⟿"), { fonts: ["Look 610"], lacking: "⟿", complete: false });
            offline(() => null);
            await assert.rejects(load("東京", 620), CardFetchError);
            assert.deepEqual(await load("Привет, 5 € or ₹500", 620), { fonts: [], lacking: "", complete: false });
            await assert.rejects(load("Only ₩500", 620), CardFetchError);
        });
    });

    it("takes out emoji it can't draw", async () => {
        offline(known);
        assert.deepEqual(await withDrawableEmoji({ title: "New 🫨 one 🚀" }), { texts: { title: "New one 🚀" }, complete: true });
        await assert.rejects(drawCard(prepareCard(card({ title: "🫨" })).card), (error) => error instanceof CardError && error.field === "title");
        offline(() => null);
        assert.deepEqual(await withDrawableEmoji({ title: "Go 🎉", text: "a\n🎉\nb" }), { texts: { title: "Go", text: "a\nb" }, complete: false });
        // It may be there on a later try, which a step makes by itself.
        await assert.rejects(drawCard(prepareCard(card({ title: "🎉" })).card), CardFetchError);
    });

    it("refuses a photo on this server's own network, and draws a made-up one for a preview", async () => {
        offline(known);
        const photo = prepareCard(card({ layout: "photo", title: "", photo: "http://169.254.169.254/latest/meta-data" })).card;
        await assert.rejects(drawCard(photo), (error) => error instanceof CardPhotoError && !error.transient && /private or internal/.test(error.message));
        const behind = prepareCard(card({ photo: "http://localhost/a.jpg" })).card;
        await assert.rejects(drawCard(behind), CardPhotoError);
        // From its address, a card whose photo is gone is still a card.
        assert.equal((await drawCard(behind, { fromLink: true })).complete, false);
        assert.equal((await drawCard({ ...photo, photo: "" }, { sample: true })).height, SHAPES.portrait.height);
    });

    it("says so on a server without the image library, and keeps the reason in the log", async (t) => {
        const log = t.mock.method(console, "error", () => {});
        const missing = async () => { throw new Error("Could not load C:\\app\\sharp-win32-x64.node"); };
        await assert.rejects(loadSharp(missing), (error) => error instanceof CardError && /npm ci/.test(error.message) && !/C:/.test(error.message));
        assert.equal(log.mock.callCount(), 1);
    });

    it("never loads the image library with a file: every workflow's route would then fail without it", () => {
        const folder = new URL("./server/", import.meta.url);
        for (const name of readdirSync(folder)) assert.doesNotMatch(readFileSync(new URL(name, folder), "utf8"), /^import (?!type ).*"sharp"/m, name);
    });
});

describe("the step's settings", () => {
    it("replaces what is missing or wrong", () => {
        const data = toImageCardData({ layout: "poem", shape: 4, theme: "gone", colors: { text: "red" }, title: "Hi" });
        assert.equal(data.layout, "headline");
        assert.equal(data.shape, "portrait");
        assert.equal(data.theme, "midnight");
        assert.equal(data.colors.text, THEMES[0].colors.text);
        assert.equal(data.variableName, "card");
        assert.deepEqual(toImageCardData(null), toImageCardData({}));
    });

    it("finds what has to be changed, and trusts variables until the run", () => {
        const of = (data: object) => imageCardProblem(toImageCardData(data))?.field ?? null;
        assert.equal(of({}), "title");
        assert.equal(of({ title: "Hi" }), null);
        assert.equal(of({ title: `{{ai.text}}${"x".repeat(400)}` }), null);
        assert.equal(of({ title: "x".repeat(400) }), "title");
        assert.equal(of({ title: "Hi", photo: "beach.jpg" }), "photo");
        assert.equal(of({ title: "Hi", photo: "{{image.url}}" }), null);
        assert.equal(of({ layout: "photo" }), "photo");
        assert.equal(of({ title: "Hi", variableName: "1st" }), "variableName");
    });

    it("previews with sample words where a run would fill them in", () => {
        const preview = previewCard(toImageCardData({ title: "Weekly: {{rss.title}}", text: "{{ai.text}}", footer: "@me" }));
        assert.equal(preview.card.title, "Weekly: ‹title›");
        assert.equal(preview.card.text, "Small changes, made once, that pay you back every week.");
        assert.equal(preview.card.footer, "@me");
        assert.deepEqual([preview.sampleWords, preview.samplePhoto], [true, false]);
        const own = previewCard(toImageCardData({ title: "Mine" }));
        assert.deepEqual([own.card.title, own.sampleWords], ["Mine", false]);
        assert.equal(previewCard(toImageCardData({ layout: "photo" })).samplePhoto, true);
        assert.equal(previewCard(toImageCardData({ layout: "number", title: "{{stats.percent}}%" })).card.title, "87%");
    });

    it("says on the canvas what it makes", () => {
        assert.equal(describeImageCard(toImageCardData({})), "Double-click to set up");
        assert.equal(describeImageCard(toImageCardData({ layout: "quote", title: "Hi", theme: "forest" })), "Quote · Forest · 4:5");
        assert.equal(describeImageCard(toImageCardData({ layout: "photo", photo: "{{image.url}}", shape: "square" })), "Photo · 1:1");
    });

    it("gives later steps its results, under the name it was given", () => {
        const nodes = [{ id: "a", type: "IMAGE_CARD", data: { variableName: "post" } }, { id: "b", type: "INSTAGRAM_POST", data: {} }].map((node) => ({ ...node, position: { x: 0, y: 0 } }));
        const paths = getUpstreamVariables("b", nodes, [{ id: "e", source: "a", target: "b" }]).map(({ path }) => path);
        assert.deepEqual(paths, ["url", "alt", "name", "width", "height", "mimeType", "sizeBytes", "public"].map((path) => `post.${path}`));
    });

    it("doesn't show the author's picture in a shared workflow", () => {
        assert.equal(publicNodeData({ layout: "photo", photo: "https://my-bucket.com/me.jpg" }, "IMAGE_CARD").photo, "");
        assert.equal(publicNodeData({ layout: "photo", photo: "{{image.url}}" }, "IMAGE_CARD").photo, "{{image.url}}");
    });
});
