/**
 * Links to files in a person's own storage: how they are read, what is made of the file behind one, and which one a
 * run picks. No network and no database: the storage and the list of used links are stand-ins.
 */
import assert from "node:assert/strict"
import { test } from "node:test"
import sharp from "sharp"
import { assetsFields, assetsProblem, describeAssets, toAssetsData } from "@/features/executions/components/assets/config"
import { SINGLE_VARIABLE, lookup } from "@/features/executions/components/if-else/evaluate"
import { render } from "@/features/executions/components/modify/apply"
import { publicNodeData } from "@/features/explore/server/public-data"
import { getUpstreamVariables } from "@/lib/workflow-variables"
import { readPicture } from "./lib/image-info"
import { MAX_LINKS, directLink, isOneLink, linkIdentity, linkName, linkOfRow, linksProblem, parseLinks, resolveLinks, type OwnLink } from "./lib/links"
import { LinkError, instagramReason } from "./server/link-check"
import { MAX_CHECKS, pickLink, type LinkPickOptions } from "./server/link-pick"
import type { LinkUse, LinkUses } from "./server/link-uses"
import type { LinkFile } from "./types"

/* ---------------------------------- reading what is typed ---------------------------------- */

test("links are read one per line, each with an optional caption", () => {
    const text = "https://a.com/1.jpg | First day\r\n\r\n  https://a.com/2.jpg|Second | with a bar\nhttps://a.com/3.jpg"
    assert.deepEqual(parseLinks(text).map(({ line, link, caption }) => [line, link, caption]), [
        [1, "https://a.com/1.jpg", "First day"],
        [3, "https://a.com/2.jpg", "Second | with a bar"],
        [4, "https://a.com/3.jpg", ""],
    ])
})

test("several links on one line are several links, and commas inside a link are left alone", () => {
    assert.deepEqual(parseLinks("https://a.com/1.jpg, https://a.com/2.jpg https://a.com/3.jpg").map((line) => line.link), ["https://a.com/1.jpg", "https://a.com/2.jpg", "https://a.com/3.jpg"])
    assert.deepEqual(parseLinks("https://res.cloudinary.com/demo/image/upload/w_400,h_300/sample.jpg").map((line) => line.link), ["https://res.cloudinary.com/demo/image/upload/w_400,h_300/sample.jpg"])
})

test("a bar inside a variable does not start the caption", () => {
    const [line] = parseLinks("{{#each rows as |row|}}{{row.url}} {{/each}} | {{ai.caption}}")
    assert.equal(line.link, "{{#each rows as |row|}}{{row.url}} {{/each}}")
    assert.equal(line.caption, "{{ai.caption}}")
    assert.equal(line.hasVariables, true)
})

test("what is wrong with the box is said with its line", () => {
    assert.match(linksProblem("  \n ")!, /Paste at least one link/)
    assert.match(linksProblem("beach.jpg")!, /^“beach\.jpg” is not a web address/)
    assert.match(linksProblem("https://a.com/1.jpg\nftp://a.com/2.jpg")!, /^Line 2: “ftp:\/\/a\.com\/2\.jpg” is not a web address/)
    assert.match(linksProblem("https://a.com/1.jpg\n| only words")!, /^Line 2: There is a caption but no link/)
    assert.match(linksProblem(Array.from({ length: MAX_LINKS + 1 }, (_, index) => `https://a.com/${index}.jpg`).join("\n"))!, /That is 101 links/)
    assert.match(linksProblem(`https://a.com/1.jpg | ${"x".repeat(2201)}`)!, /caption is 2,201 characters/)
    assert.equal(linksProblem("https://a.com/1.jpg\n{{row.image}} | {{row.text}}"), null)
})

test("share links become the address of the file itself", () => {
    const id = "1AbC-dEf_GhIjKlMnOpQrStUvWxYz01234"
    const drive = `https://drive.google.com/uc?export=download&id=${id}`
    assert.equal(directLink(`https://drive.google.com/file/d/${id}/view?usp=sharing`), drive)
    assert.equal(directLink(`https://drive.google.com/file/u/0/d/${id}/view`), drive)
    assert.equal(directLink(`https://drive.google.com/open?id=${id}`), drive)
    assert.equal(directLink(drive), drive)
    assert.equal(directLink(`https://drive.google.com/file/d/${id}/view?resourcekey=0-abc`), `${drive}&resourcekey=0-abc`)
    assert.equal(directLink("https://www.dropbox.com/scl/fi/abc/beach.jpg?rlkey=k1&dl=0"), "https://www.dropbox.com/scl/fi/abc/beach.jpg?rlkey=k1&raw=1")
    assert.equal(directLink("https://github.com/me/photos/blob/main/summer/beach%201.jpg"), "https://raw.githubusercontent.com/me/photos/main/summer/beach%201.jpg")
    // Folders and everything else are left as they are.
    for (const link of ["https://drive.google.com/drive/folders/abc", "https://www.dropbox.com/scl/fo/abc/x?dl=0", "https://github.com/me/photos", "https://a.com/x.jpg?dl=0", "not a link"]) assert.equal(directLink(link), link)
})

test("a link is called by its file's name", () => {
    assert.equal(linkName("https://a.com/photos/beach%20day.jpg?v=2"), "beach day.jpg")
    assert.equal(linkName("https://a.com/"), "a.com")
    assert.equal(linkName("https://drive.google.com/uc?export=download&id=x"), "Google Drive file")
    assert.equal(linkName("https://a.com/50%.jpg"), "50%.jpg")
})

test("variables give one link, a list, or nothing", () => {
    const context = {
        row: { image: "https://db.com/a.jpg", text: "From my table", none: "" },
        rows: ["https://db.com/a.jpg", "https://db.com/b.jpg"],
        list: JSON.stringify(["https://db.com/c.jpg", "https://db.com/d.jpg"]),
        lines: "- https://db.com/e.jpg\n- https://db.com/f.jpg.",
        words: "no link here",
    }
    const run = (text: string) => resolveLinks(text, { fill: (template) => render(template, context) })
    assert.deepEqual(run("{{row.image}} | {{row.text}}!"), { links: [{ url: "https://db.com/a.jpg", caption: "From my table!" }], list: false, unusable: [] })
    assert.deepEqual(run("{{rows}}").links.map((link) => link.url), ["https://db.com/a.jpg", "https://db.com/b.jpg"])
    assert.deepEqual(run("{{list}}").links.map((link) => link.url), ["https://db.com/c.jpg", "https://db.com/d.jpg"])
    assert.deepEqual(run("{{lines}}").links.map((link) => link.url), ["https://db.com/e.jpg", "https://db.com/f.jpg"])
    // Spaces and accents, as in a file's name kept in a table, are written so that every service can read them.
    assert.equal(resolveLinks("https://cdn.com/{{row.name}}", { fill: () => "https://cdn.com/beach day é.jpg" }).links[0].url, "https://cdn.com/beach%20day%20%C3%A9.jpg")
    // The same link twice counts once, and lines that gave nothing are said.
    const mixed = run("https://db.com/a.jpg\n{{row.image}}\n{{row.none}}\n{{words}}")
    assert.deepEqual(mixed.links.map((link) => link.url), ["https://db.com/a.jpg"])
    assert.deepEqual(mixed.unusable, ["{{row.none}} is empty in this run, so it gave no link", "{{words}} gave “no link here”, which is not a web address"])
})

test("a list of rows gives one file for each, with its caption", () => {
    const context = {
        db: { rows: [
            { id: 1, page_url: "https://shop.com/mug", image_url: "https://db.com/mug.jpg", Caption: "A mug" },
            { id: 2, page_url: "https://shop.com/cup", image_url: null, Caption: "A cup" },
            { id: 3, page_url: "https://shop.com/jug", image_url: "https://db.com/jug.jpg" },
        ] },
        // A database whose files are lists inside a row, next to the page's own link.
        notion: { items: [{ url: "https://notion.so/1", properties: { Photo: ["https://files.com/1.jpg", "https://files.com/2.jpg"], Caption: "First" } }] },
        sheet: { row: { "Link": "https://a.com/x.jpg", Notes: "see https://a.com/notes" } },
        none: { rows: [] },
    }
    const fill = (template: string) => render(template, context)
    const value = (template: string) => {
        const single = SINGLE_VARIABLE.exec(template)
        return single ? lookup(single[1], context) ?? "" : fill(template)
    }
    const run = (text: string) => resolveLinks(text, { fill, value })
    const links = [{ url: "https://db.com/mug.jpg", caption: "A mug" }, { url: "https://db.com/jug.jpg", caption: "" }]
    assert.deepEqual(run("{{db.rows}}"), { links, list: true, unusable: ["1 row of {{db.rows}} had no link"] })
    // As JSON, which is how some steps offer their lists.
    assert.deepEqual(run("{{json db.rows}}").links, links)
    assert.deepEqual(run("{{db.rows}} | New in the shop").links.map((link) => link.caption), ["New in the shop", "New in the shop"])
    assert.deepEqual(run("{{notion.items}}").links, [{ url: "https://files.com/1.jpg", caption: "First" }])
    assert.deepEqual(run("{{sheet.row}}").links, [{ url: "https://a.com/x.jpg", caption: "" }])
    assert.deepEqual(run("{{none.rows}}").unusable, ["{{none.rows}} is empty in this run, so it gave no link"])
    assert.deepEqual(run("{{gone.rows}}").unusable, ["{{gone.rows}} is empty in this run, so it gave no link"])
    assert.deepEqual(resolveLinks("{{rows}}", { fill: () => "", value: () => [{ id: 1 }, null, { url: "https://a.com/1.jpg" }] }), { links: [{ url: "https://a.com/1.jpg", caption: "" }], list: true, unusable: ["2 rows of {{rows}} had no link"] })
})

test("a file that is signed anew each time is still the same file", () => {
    const same = (first: string, second: string) => assert.equal(linkIdentity(first), linkIdentity(second))
    same("https://b.s3.amazonaws.com/a.jpg?X-Amz-Date=1&X-Amz-Expires=60&X-Amz-Signature=x&w=1", "https://b.s3.amazonaws.com/a.jpg?X-Amz-Date=2&X-Amz-Expires=60&X-Amz-Signature=y&w=1")
    same("https://x.supabase.co/storage/v1/object/sign/b/a.jpg?token=one", "https://x.supabase.co/storage/v1/object/sign/b/a.jpg?token=two")
    same("https://x.blob.core.windows.net/b/a.jpg?sv=1&se=1&sr=b&sp=r&sig=one", "https://x.blob.core.windows.net/b/a.jpg?sv=1&se=2&sr=b&sp=r&sig=two")
    same("https://x.supabase.co/storage/v1/object/sign/b/4f1c?token=one", "https://x.supabase.co/storage/v1/object/sign/b/4f1c?token=two")
    same("https://d1.cloudfront.net/4f1c?Expires=1&Signature=a&Key-Pair-Id=K", "https://d1.cloudfront.net/4f1c?Expires=2&Signature=b&Key-Pair-Id=K")
    // Anything else in a link may say which file it is.
    assert.notEqual(linkIdentity("https://a.com/download?token=one"), linkIdentity("https://a.com/download?token=two"))
    for (const link of ["https://a.com/file?id=1&se=2", "https://a.com/A%20b.jpg?v=3", "https://drive.google.com/uc?export=download&id=abc"]) assert.equal(linkIdentity(link), link)
    assert.equal(resolveLinks("https://a.com/1.jpg?token=a\nhttps://a.com/1.jpg?token=b", { fill: String }).links.length, 1)
})

test("a list with one link in it is still a list, and one row is not", () => {
    const row = { image_url: "https://a.com/1.jpg" }
    const isList = (text: string, value?: unknown) => resolveLinks(text, { fill: () => "", value: () => value }).list
    assert.equal(isList("https://a.com/1.jpg"), false)
    assert.equal(isList("{{db.row.image_url}}", row.image_url), false)
    assert.equal(isList("{{db.row}}", row), false)
    assert.equal(isList("{{json db.row}}", JSON.stringify(row)), false)
    assert.equal(isList("{{db.rows}}", [row]), true)
    assert.equal(isList("{{json db.rows}}", JSON.stringify([row])), true)
    assert.equal(isList("{{ai.text}}", "https://a.com/1.jpg, https://a.com/2.jpg"), true)
    assert.equal(isList("https://a.com/1.jpg\n{{db.row.image_url}}", ""), true)
})

test("the file's column is found by its name", () => {
    const url = (row: object) => linkOfRow(row)?.url ?? null
    assert.equal(url({ url: "https://a.com/page", imageUrl: "https://a.com/1.jpg" }), "https://a.com/1.jpg")
    assert.equal(url({ file_name: "mug.jpg", url: "https://a.com/mug.jpg" }), "https://a.com/mug.jpg")
    assert.equal(url({ author: "https://a.com/me", link: "https://a.com/file/1" }), "https://a.com/file/1")
    assert.equal(url({ where: "https://a.com/1" }), "https://a.com/1")
    assert.equal(url({ page_url: "https://a.com/page", cover: "https://a.com/1.jpg?w=9" }), "https://a.com/1.jpg?w=9")
    // Small copies come after the picture itself, wherever they are in the row.
    assert.equal(url({ thumbnail_url: "https://a.com/small.jpg", url: "https://a.com/big.jpg" }), "https://a.com/big.jpg")
    assert.equal(url({ image_preview: "https://a.com/small.jpg", image: "https://a.com/big.jpg" }), "https://a.com/big.jpg")
    assert.equal(url({ thumbnail_url: "https://a.com/small.jpg", name: "Mug" }), "https://a.com/small.jpg")
    // Words that only look like one of a file.
    assert.equal(url({ photographer_url: "https://a.com/me", profile_url: "https://a.com/you", profile: null, link: "https://a.com/1.jpg" }), "https://a.com/1.jpg")
    for (const name of ["image", "Images", "imageurl", "image_url", "coverImage", "Photo 2", "hero-picture-link"]) assert.equal(url({ url: "https://a.com/a.jpg", [name]: "https://a.com/b.jpg" }), "https://a.com/b.jpg", name)
    // Airtable keeps a file in a list, with smaller copies of it.
    assert.equal(url({ fields: { Photo: [{ id: "a", url: "https://a.com/big.jpg", filename: "x.jpg", thumbnails: { small: { url: "https://a.com/small.jpg" } } }] } }), "https://a.com/big.jpg")
    const both = { image_url: "https://a.com/1.jpg", video_url: "https://a.com/1.mp4", imageCaption: "Both" }
    assert.deepEqual([linkOfRow(both, "video"), linkOfRow(both, "image")?.url], [{ url: "https://a.com/1.mp4", caption: "Both" }, "https://a.com/1.jpg"])
    assert.equal(linkOfRow({ ...both, video_url: null }, "video"), null)
    assert.equal(linkOfRow({ media: "https://a.com/1.mp4" }, "video")?.url, "https://a.com/1.mp4")
    for (const empty of [{ "Image link": "", url: "https://a.com/page" }, { photos: [], url: "https://a.com/page" }, { properties: { Photo: null }, url: "https://a.com/page" }, { id: 4 }, {}]) assert.equal(url(empty), null)
})

/* ---------------------------------- what a file is ---------------------------------- */

test("a picture's format and size are read from its first bytes", async () => {
    const picture = sharp({ create: { width: 640, height: 480, channels: 3, background: "#4477aa" } })
    const cases = [
        ["image/jpeg", await picture.clone().jpeg().toBuffer()],
        ["image/png", await picture.clone().png().toBuffer()],
        ["image/gif", await picture.clone().gif().toBuffer()],
        ["image/webp", await picture.clone().webp({ quality: 60 }).toBuffer()],
        ["image/webp", await picture.clone().webp({ lossless: true }).toBuffer()],
        // With see-through parts, WebP is written in its third, extended shape.
        ["image/webp", await sharp({ create: { width: 640, height: 480, channels: 4, background: { r: 1, g: 2, b: 3, alpha: 0.4 } } }).webp({ quality: 60 }).toBuffer()],
        ["image/avif", await picture.clone().avif({ quality: 40, effort: 0 }).toBuffer()],
    ] as const
    for (const [mimeType, bytes] of cases) assert.deepEqual(readPicture(bytes), { mimeType, size: { width: 640, height: 480 } }, mimeType)
    assert.deepEqual(readPicture(Buffer.from(`<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg"/>`)), { mimeType: "image/svg+xml", size: null })
    for (const other of ["", "<!doctype html><html><svg></svg></html>", "%PDF-1.7", "hello"]) assert.equal(readPicture(Buffer.from(other)), null, other)
    // A file that is cut off right after its first bytes says what it is, and nothing breaks.
    for (const [mimeType, bytes] of cases) for (const length of [3, 12, 20, 27]) assert.doesNotThrow(() => readPicture(bytes.subarray(0, length)), mimeType)
})

const file = (changes: Partial<LinkFile> = {}): LinkFile => ({ kind: "image", mimeType: "image/jpeg", name: "x.jpg", width: 1080, height: 1350, sizeBytes: 300_000, ...changes })

test("Instagram's rules are told in words", () => {
    assert.equal(instagramReason(file()), null)
    assert.equal(instagramReason(file({ width: null, height: null, sizeBytes: null })), null)
    assert.match(instagramReason(file({ mimeType: "image/png" }))!, /only takes JPEG pictures, and this is PNG/)
    assert.match(instagramReason(file({ height: 1920 }))!, /taller than 4:5/)
    assert.equal(instagramReason(file({ kind: "video", mimeType: "video/mp4" })), null)
    assert.match(instagramReason(file({ kind: "video", mimeType: "video/webm" }))!, /MP4 and MOV videos, and this is WebM/)
})

/* ---------------------------------- picking one ---------------------------------- */

/** The list of used links, in memory. */
function memory() {
    const marks = new Map<string, LinkUse>()
    let clock = Date.parse("2026-01-01T00:00:00Z")
    const uses: LinkUses = {
        read: async (urls) => new Map(urls.flatMap((url) => (marks.has(url) ? [[url, marks.get(url)!] as const] : []))),
        claim: async (url) => {
            if (marks.has(url)) return false
            marks.set(url, { count: 1, lastUsedAt: new Date(clock += 1000) })
            return true
        },
        claimAgain: async (url, seen) => {
            const mark = marks.get(url)
            if (!mark || mark.lastUsedAt.getTime() !== seen.lastUsedAt.getTime()) return null
            marks.set(url, { count: mark.count + 1, lastUsedAt: new Date(clock += 1000) })
            return mark.count + 1
        },
    }
    return { marks, uses }
}

const LINKS: OwnLink[] = ["a", "b", "c"].map((name) => ({ url: `https://s.com/${name}.jpg`, caption: `Caption ${name}` }))
const NEXT: LinkPickOptions = { mode: "next", kind: "image", startOver: false, instagramOnly: true }

/** A storage: what each link leads to. Anything not listed is a good JPEG. */
const storage = (files: Record<string, LinkFile | LinkError> = {}) => {
    const looked: string[] = []
    return {
        looked,
        inspect: async (url: string) => {
            const name = url.split("/").at(-1)!
            looked.push(name)
            const found = files[name] ?? file({ name })
            if (found instanceof LinkError) throw found
            return found
        },
    }
}

test("the next unused link is taken in order, then the step stops", async () => {
    const { uses } = memory()
    const { inspect } = storage()
    const picked = []
    for (let run = 0; run < 3; run++) picked.push(await pickLink(LINKS, NEXT, { uses, inspect }))
    assert.deepEqual(picked.map((pick) => [pick.file.name, pick.caption, pick.remaining, pick.timesUsed, pick.restarted]), [
        ["a.jpg", "Caption a", 2, 1, false], ["b.jpg", "Caption b", 1, 1, false], ["c.jpg", "Caption c", 0, 1, false],
    ])
    await assert.rejects(pickLink(LINKS, NEXT, { uses, inspect }), (error: LinkError) => /All 3 links have been used/.test(error.message) && !error.transient)
    // A link added later is the next one.
    const more = await pickLink([...LINKS, { url: "https://s.com/d.jpg", caption: "" }], NEXT, { uses, inspect })
    assert.equal(more.file.name, "d.jpg")
})

test("starting over goes back to the one used longest ago", async () => {
    const { uses } = memory()
    const { inspect } = storage()
    const options = { ...NEXT, startOver: true }
    const names = []
    for (let run = 0; run < 7; run++) {
        const pick = await pickLink(LINKS, options, { uses, inspect })
        names.push(`${pick.file.name}${pick.restarted ? ` again (${pick.timesUsed})` : ""}`)
    }
    assert.deepEqual(names, ["a.jpg", "b.jpg", "c.jpg", "a.jpg again (2)", "b.jpg again (2)", "c.jpg again (2)", "a.jpg again (3)"])
})

test("a broken or unsuitable link is passed over, and stays unused", async () => {
    const { uses, marks } = memory()
    const { inspect } = storage({ "a.jpg": new LinkError("Nothing was found at this address (404)."), "b.jpg": file({ name: "b.png", mimeType: "image/png" }) })
    const pick = await pickLink(LINKS, NEXT, { uses, inspect })
    assert.equal(pick.file.name, "c.jpg")
    assert.deepEqual([...marks.keys()], ["https://s.com/c.jpg"])
    assert.deepEqual(pick.skipped, [
        { name: "a.jpg", reason: "Nothing was found at this address (404)." },
        { name: "b.png", reason: "Instagram only takes JPEG pictures, and this is PNG." },
    ])
    // Nothing is left that works: the message says why, and how to allow a PNG.
    await assert.rejects(pickLink(LINKS, NEXT, { uses, inspect }), /None of the 2 links that are left could be used\. a\.jpg: Nothing was found at this address \(404\)\. b\.png: Instagram only takes JPEG.*switch off “Only assets Instagram accepts”/)
    const png = await pickLink(LINKS, { ...NEXT, instagramOnly: false }, { uses, inspect })
    assert.equal(png.file.name, "b.png")
})

test("a storage that is busy is worth another try, a missing file is not", async () => {
    const { uses } = memory()
    const busy = storage({ "a.jpg": new LinkError("The site had a problem (503).", true), "b.jpg": new LinkError("Gone."), "c.jpg": new LinkError("Gone.") })
    await assert.rejects(pickLink(LINKS, NEXT, { uses, inspect: busy.inspect }), (error: LinkError) => error.transient)
    const missing = storage({ "a.jpg": new LinkError("Gone."), "b.jpg": new LinkError("Gone."), "c.jpg": new LinkError("Gone.") })
    await assert.rejects(pickLink(LINKS, NEXT, { uses, inspect: missing.inspect }), (error: LinkError) => !error.transient)
})

test("a long list of dead links does not hold a run up", async () => {
    const links = Array.from({ length: 60 }, (_, index) => ({ url: `https://s.com/${index}.jpg`, caption: "" }))
    const dead = storage(Object.fromEntries(links.map((_, index) => [`${index}.jpg`, new LinkError("Gone.")])))
    await assert.rejects(pickLink(links, NEXT, { uses: memory().uses, inspect: dead.inspect }), /None of the 60 links could be used \(the first 40 were tried\)\..*And 37 more\./)
    assert.equal(dead.looked.length, MAX_CHECKS)
    // A slow storage uses the time up before the count.
    let time = 0
    const slow = storage(Object.fromEntries(links.map((_, index) => [`${index}.jpg`, new LinkError("Slow.", true)])))
    await assert.rejects(pickLink(links, NEXT, { uses: memory().uses, now: () => (time += 10_000), inspect: slow.inspect }))
    assert.ok(slow.looked.length <= 11, `looked at ${slow.looked.length}`)
})

test("links that can't be used don't block the ones behind them, and the order is kept", async () => {
    const links = Array.from({ length: 30 }, (_, index) => ({ url: `https://s.com/${index}.jpg`, caption: "" }))
    const pngs = storage(Object.fromEntries(links.slice(0, 12).map((_, index) => [`${index}.jpg`, file({ name: `${index}.png`, mimeType: "image/png" })])))
    const { uses, marks } = memory()
    // The second to answer is not the second in line.
    const inspect = async (url: string) => {
        await new Promise((resolve) => setTimeout(resolve, url.endsWith("/12.jpg") ? 15 : 1))
        return pngs.inspect(url)
    }
    assert.equal((await pickLink(links, NEXT, { uses, inspect })).file.name, "12.jpg")
    assert.equal((await pickLink(links, NEXT, { uses, inspect })).file.name, "13.jpg")
    assert.equal(marks.size, 2)
    // When the first is fine, no other is asked for.
    const good = storage()
    await pickLink(links, NEXT, { uses: memory().uses, inspect: good.inspect })
    assert.deepEqual(good.looked, ["0.jpg"])
})

test("two runs at once never get the same link", async () => {
    const { uses, marks } = memory()
    const { inspect } = storage()
    // The other run takes "a" while this one is still looking at it.
    const first = await pickLink(LINKS, NEXT, { uses, inspect: async (url) => { if (url.endsWith("a.jpg")) await uses.claim(url); return inspect(url) } })
    assert.equal(first.file.name, "b.jpg")
    for (const link of LINKS) if (!marks.has(link.url)) await uses.claim(link.url)
    const again = await pickLink(LINKS, { ...NEXT, startOver: true }, {
        uses,
        inspect: async (url) => {
            const seen = (await uses.read([url])).get(url)!
            if (url.endsWith("a.jpg")) await uses.claimAgain(url, seen)
            return inspect(url)
        },
    })
    assert.equal(again.file.name, "b.jpg")
    assert.equal(again.restarted, true)
})

test("a list with one link in it uses that one once", async () => {
    const { uses } = memory()
    const { inspect } = storage()
    const [only] = LINKS
    const pick = await pickLink([only], NEXT, { uses, inspect })
    assert.deepEqual([pick.timesUsed, pick.remaining, pick.total], [1, 0, 1])
    await assert.rejects(pickLink([only], NEXT, { uses, inspect }), /The one link in the list has been used\. Add more,/)
    // The next day there is a second row.
    assert.equal((await pickLink(LINKS.slice(0, 2), NEXT, { uses, inspect })).file.name, "b.jpg")
})

test("one link is always that link, and is not used up", async () => {
    const { uses, marks } = memory()
    const { inspect } = storage({ "a.jpg": file({ name: "a.png", mimeType: "image/png" }) })
    for (let run = 0; run < 2; run++) {
        const pick = await pickLink(LINKS.slice(0, 1), { ...NEXT, always: true }, { uses, inspect })
        assert.deepEqual([pick.file.name, pick.timesUsed, pick.remaining], ["a.png", null, null])
    }
    assert.equal(marks.size, 0)
    await assert.rejects(pickLink(LINKS.slice(0, 1), { ...NEXT, kind: "video", always: true }, { uses, inspect }), /a\.png can't be used\. It is a picture, and this step picks videos\./)
})

test("random takes any link that works, without using it up", async () => {
    const { uses, marks } = memory()
    const { inspect, looked } = storage({ "c.jpg": new LinkError("Gone.") })
    const pick = await pickLink(LINKS, { ...NEXT, mode: "random" }, { uses, inspect, random: () => 0 })
    assert.notEqual(pick.file.name, "c.jpg")
    assert.ok(looked.length >= 1)
    assert.equal(marks.size, 0)
    const seen = new Set<string>()
    for (let run = 0; run < 60; run++) seen.add((await pickLink(LINKS, { ...NEXT, mode: "random" }, { uses, inspect: storage().inspect })).file.name)
    assert.equal(seen.size, 3)
})

/* ---------------------------------- the step's settings ---------------------------------- */

test("steps saved before links existed still pick from the Assets page", () => {
    const old = toAssetsData({ variableName: "image", mode: "next", folderName: "Logos", folderId: "a".repeat(24) })
    assert.equal(old.source, "library")
    assert.equal(assetsProblem(old), null)
    assert.equal(describeAssets(old), "Next unused picture · Logos")
    assert.ok(assetsFields(old).some(([path]) => path === "expiresAt"))
})

test("a step with links says what it does on the canvas", () => {
    const links = (ownLinks: string, more = {}) => toAssetsData({ source: "links", ownLinks, ...more })
    assert.equal(assetsProblem(links(""))?.field, "ownLinks")
    assert.equal(describeAssets(links("")), "Double-click to set up")
    assert.equal(describeAssets(links("https://a.com/beach.jpg")), "beach.jpg · your storage")
    assert.equal(describeAssets(links("https://a.com/1.jpg\nhttps://a.com/2.jpg")), "Next unused picture · 2 links")
    assert.equal(describeAssets(links("{{row.image}}", { mode: "random" })), "Random picture · your storage")
    // "One chosen" was set while the step still picked from the Assets page: it means nothing for links.
    assert.equal(assetsProblem(links("https://a.com/1.jpg\nhttps://a.com/2.jpg", { mode: "specific" })), null)
    assert.equal(isOneLink("{{row.image}}"), false)
})

test("later steps are offered what a link gives, and no ID to delete", () => {
    const variables = getUpstreamVariables(
        "post",
        [
            { id: "pick", type: "ASSETS", position: { x: 0, y: 0 }, data: { source: "links", ownLinks: "https://a.com/1.jpg", variableName: "image" } },
            { id: "post", type: "INSTAGRAM_POST", position: { x: 1, y: 0 }, data: {} },
        ],
        [{ id: "e", source: "pick", target: "post" }],
    ).map((variable) => variable.path)
    assert.ok(variables.includes("image.url"))
    assert.ok(variables.includes("image.caption"))
    assert.ok(!variables.includes("image.id"))
})

test("a shared workflow never shows its author's links", () => {
    const shared = publicNodeData({ source: "links", ownLinks: "https://my-bucket.com/private/1.jpg | For my eyes" }, "ASSETS")
    assert.equal(shared.ownLinks, "")
    assert.equal(shared.source, "links")
    // A variable from an earlier step is nobody's link.
    assert.equal(publicNodeData({ source: "links", ownLinks: "{{row.image}}" }, "ASSETS").ownLinks, "{{row.image}}")
    assert.equal(publicNodeData({ source: "links", ownLinks: "{{row.image}} | {{row.caption}}\n{{row.second}}" }, "ASSETS").ownLinks, "{{row.image}} | {{row.caption}}\n{{row.second}}")
    for (const own of ["{{row.image}}\nhttps://my-bucket.com/2.jpg", "{{row.image}} | For my eyes", "https://my-bucket.com/{{row.name}}", '{{default "https://my-bucket.com/2.jpg"}}']) assert.equal(publicNodeData({ source: "links", ownLinks: own }, "ASSETS").ownLinks, "", own)
})
