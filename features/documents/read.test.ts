import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { UnreadableFile, type Page } from "./lib/document"
import { readDocx } from "./lib/docx"
import { cutPassages, outlineText } from "./lib/passages"
import { readPdf } from "./lib/pdf"
import { docxOf, paragraph, pdfOf, zipOf, type Drawn } from "./lib/test-files"

const textOf = (page: Page) => page.blocks.map(({ text }) => text)
const refuses = (pattern: RegExp) => (error: unknown) => {
  assert.ok(error instanceof UnreadableFile, String(error))
  assert.match(error.message, pattern)
  return true
}

const STYLES = `<w:styles>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
  <w:style w:type="paragraph" w:styleId="Titel"><w:name w:val="Title"/></w:style>
  <w:style w:type="paragraph" w:styleId="berschrift1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:numPr><w:numId w:val="1"/></w:numPr><w:outlineLvl w:val="0"/></w:pPr></w:style>
  <w:style w:type="paragraph" w:styleId="berschrift2"><w:name w:val="heading 2"/><w:pPr><w:numPr><w:ilvl w:val="1"/><w:numId w:val="1"/></w:numPr></w:pPr></w:style>
  <w:style w:type="paragraph" w:styleId="Eigen"><w:name w:val="My heading"/><w:basedOn w:val="berschrift2"/></w:style>
  <w:style w:type="paragraph" w:styleId="TOC1"><w:name w:val="toc 1"/></w:style>
</w:styles>`

const NUMBERING = `<w:numbering>
  <w:abstractNum w:abstractNumId="0">
    <w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1"/></w:lvl>
    <w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1.%2"/></w:lvl>
  </w:abstractNum>
  <w:abstractNum w:abstractNumId="5">
    <w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="lowerLetter"/><w:lvlText w:val="(%1)"/></w:lvl>
    <w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="lowerRoman"/><w:lvlText w:val="%2."/></w:lvl>
  </w:abstractNum>
  <w:abstractNum w:abstractNumId="7"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/><w:lvlText w:val="\uF0B7"/></w:lvl></w:abstractNum>
  <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
  <w:num w:numId="2"><w:abstractNumId w:val="5"/></w:num>
  <w:num w:numId="3"><w:abstractNumId w:val="7"/></w:num>
  <w:num w:numId="4"><w:abstractNumId w:val="5"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>
</w:numbering>`

const style = (id: string) => `<w:pStyle w:val="${id}"/>`
const list = (id: number, depth = 0) =>
  `<w:numPr><w:ilvl w:val="${depth}"/><w:numId w:val="${id}"/></w:numPr>`
const parts = {
  "word/styles.xml": STYLES,
  "word/numbering.xml": NUMBERING,
}

describe("reading a Word file", () => {
  it("counts headings and lists the way Word does", async () => {
    const { pages, sections } = await readDocx(
      docxOf(
        [
          paragraph("The lease", style("Titel")),
          paragraph("Terms ... 3", style("TOC1")),
          paragraph("Terms", style("berschrift1")),
          paragraph("Rent", style("berschrift2")),
          paragraph("paid monthly", list(2)),
          paragraph("in advance", list(2, 1)),
          paragraph("by transfer", list(2)),
          paragraph("Deposit", style("Eigen")),
          paragraph("two months", list(4)),
          paragraph("Ending it", style("berschrift1")),
          paragraph("Notice", style("berschrift2")),
          paragraph("a point", list(3)),
        ].join(""),
        parts
      )
    )
    assert.deepEqual(pages[0].blocks, [
      { text: "The lease", level: 1 },
      { text: "1 Terms", level: 1 },
      { text: "1.1 Rent", level: 2 },
      { text: "(a) paid monthly" },
      { text: "i. in advance" },
      { text: "(b) by transfer" },
      { text: "1.2 Deposit", level: 2 },
      { text: "(a) two months" },
      { text: "2 Ending it", level: 1 },
      { text: "2.1 Notice", level: 2 },
      { text: "• a point" },
    ])
    assert.deepEqual(
      sections.map(({ title }) => title),
      [
        "The lease",
        "1 Terms",
        "1.1 Rent",
        "1.2 Deposit",
        "2 Ending it",
        "2.1 Notice",
      ]
    )
  })

  it("knows the pages Word laid out, also halfway through a paragraph", async () => {
    const { pages, guessed } = await readDocx(
      docxOf(
        `${paragraph("First page.")}<w:p><w:r><w:t>It starts here</w:t></w:r><w:r><w:lastRenderedPageBreak/><w:t xml:space="preserve"> and ends there.</w:t></w:r></w:p><w:p><w:r><w:br w:type="page"/></w:r></w:p><w:p><w:r><w:lastRenderedPageBreak/><w:t>Third page.</w:t></w:r></w:p>`
      )
    )
    assert.equal(guessed, false)
    assert.deepEqual(pages.map(textOf), [
      ["First page.", "It starts here"],
      ["and ends there."],
      ["Third page."],
    ])
  })

  it("makes pages itself when the file has none", async () => {
    const long = Array.from({ length: 12 }, (_, index) =>
      paragraph(`${index} ${"word ".repeat(190)}`)
    ).join("")
    const plain = await readDocx(docxOf(long))
    assert.equal(plain.guessed, true)
    assert.equal(plain.pages.length, 4)
    const counted = await readDocx(
      docxOf(long, {
        "docProps/app.xml": "<Properties><Pages>6</Pages></Properties>",
      })
    )
    assert.equal(counted.pages.length, 6)
    const broken = await readDocx(
      docxOf(
        `${paragraph("One")}<w:p><w:r><w:br w:type="page"/><w:t>Two</w:t></w:r></w:p>${paragraph("Three", "<w:pageBreakBefore/>")}`
      )
    )
    assert.equal(broken.guessed, false)
    assert.deepEqual(broken.pages.map(textOf), [["One"], ["Two"], ["Three"]])
  })

  it("keeps tables together, row by row", async () => {
    const cell = (words: string) => `<w:tc>${paragraph(words)}</w:tc>`
    const row = (...cells: string[]) =>
      `<w:tr>${cells.map(cell).join("")}</w:tr>`
    const { pages } = await readDocx(
      docxOf(
        `<w:tbl>${row("Plan", "Price")}${row("Basic", "$5")}${row("Pro", "$12")}</w:tbl><w:tbl>${row("Only one cell, used as a box")}</w:tbl><w:tbl><w:tr>${cell("Outside")}<w:tc><w:tbl>${row("In", "side")}</w:tbl><w:p/></w:tc></w:tr></w:tbl>`
      )
    )
    assert.deepEqual(pages[0].blocks, [
      { text: "Plan | Price" },
      { text: "Basic | $5", head: "Plan | Price" },
      { text: "Pro | $12", head: "Plan | Price" },
      { text: "Only one cell, used as a box" },
      { text: "Outside | In | side" },
    ])
  })

  it("turns the page once for a row that goes on over it", async () => {
    const cell = (first: string, second: string) =>
      `<w:tc><w:p><w:r><w:t>${first}</w:t></w:r></w:p><w:p><w:r><w:lastRenderedPageBreak/><w:t>${second}</w:t></w:r></w:p></w:tc>`
    const { pages } = await readDocx(
      docxOf(
        `<w:tbl><w:tr>${cell("a", "b")}${cell("c", "d")}</w:tr><w:tr><w:tc><w:p><w:r><w:lastRenderedPageBreak/><w:t>e</w:t></w:r></w:p></w:tc><w:tc>${paragraph("f")}</w:tc></w:tr></w:tbl>`
      )
    )
    assert.deepEqual(pages.map(textOf), [["a b | c d"], [], ["e | f"]])
  })

  it("leaves out what was deleted or hidden, and what is there twice", async () => {
    const run = (words: string, properties = "") =>
      `<w:r><w:rPr>${properties}</w:rPr><w:t xml:space="preserve">${words}</w:t></w:r>`
    const { pages } = await readDocx(
      docxOf(
        `<w:p><w:pPr><w:pPrChange><w:pPr><w:pStyle w:val="Titel"/></w:pPr></w:pPrChange></w:pPr>${run("Kept")}<w:del>${run(" gone")}</w:del><w:ins>${run(" added")}</w:ins><w:moveFrom>${run(" moved")}</w:moveFrom>${run(" hidden", "<w:vanish/>")}${run(" shown", '<w:vanish w:val="0"/>')}</w:p><w:p><mc:AlternateContent><mc:Choice>${paragraph("In a box")}</mc:Choice><mc:Fallback>${paragraph("In a box")}</mc:Fallback></mc:AlternateContent></w:p>`,
        parts
      )
    )
    assert.deepEqual(pages[0].blocks, [
      { text: "Kept added shown" },
      { text: "In a box" },
    ])
  })

  it("adds notes where they belong, and reads signs and formulas", async () => {
    const { pages } = await readDocx(
      docxOf(
        `<w:p><w:r><w:t>Fish &amp; chips cost &#8364;9</w:t></w:r><w:r><w:footnoteReference w:id="2"/></w:r><w:r><w:t>.</w:t><w:br/><w:t>Next<w:t/></w:t></w:r></w:p><w:p><m:oMath><m:r><m:t>E=m</m:t></m:r><m:sSup><m:e><m:r><m:t>c</m:t></m:r></m:e><m:sup><m:r><m:t>2</m:t></m:r></m:sup></m:sSup><m:f><m:num><m:r><m:t>a</m:t></m:r></m:num><m:den><m:r><m:t>b</m:t></m:r></m:den></m:f></m:oMath></w:p>`,
        {
          "word/footnotes.xml": `<w:footnotes><w:footnote w:type="separator" w:id="-1"><w:p/></w:footnote><w:footnote w:id="2">${paragraph("In 2024.")}</w:footnote></w:footnotes>`,
        }
      )
    )
    assert.deepEqual(textOf(pages[0]), [
      "Fish & chips cost €9.\nNext [Note: In 2024.]",
      "E=mc^2a/b",
    ])
  })

  it("reads files from other programs", async () => {
    const other = zipOf(
      {
        "word\\document.xml":
          "<ns0:document><ns0:body><ns0:p><ns0:pPr><ns0:pStyle ns0:val='H'/></ns0:pPr><ns0:r><ns0:t>Hello</ns0:t></ns0:r></ns0:p></ns0:body></ns0:document>",
        "word\\styles.xml":
          "<ns0:styles><ns0:style ns0:type='paragraph' ns0:styleId='H'><ns0:name ns0:val='Heading 1'/></ns0:style></ns0:styles>",
      },
      { packed: false }
    )
    const { pages } = await readDocx(other)
    assert.deepEqual(pages[0].blocks, [{ text: "Hello", level: 1 }])
  })

  it("says what is wrong with a file it can't read", async () => {
    await assert.rejects(
      readDocx(zipOf({ "xl/workbook.xml": "<x/>" })),
      refuses(/Excel file/)
    )
    await assert.rejects(
      readDocx(zipOf({ "ppt/presentation.xml": "<x/>" })),
      refuses(/PowerPoint/)
    )
    const cut = docxOf(paragraph("Something long enough to cut"))
    await assert.rejects(readDocx(cut.slice(0, 200)), refuses(/damaged/))
    const broken = docxOf(paragraph("a".repeat(5000)))
    broken.fill(0xff, 120, 200)
    await assert.rejects(readDocx(broken), refuses(/damaged/))
  })
})

const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs")
const read = (pages: Drawn[][], options?: Parameters<typeof pdfOf>[1]) =>
  readPdf(pdfjs, pdfOf(pages, options))

/** Lines under each other, as a paragraph. */
const lines = (texts: string[], y: number, more: Partial<Drawn> = {}) =>
  texts.map(
    (text, index): Drawn => ({ text, x: 72, y: y - index * 14, ...more })
  )

describe("reading a PDF", () => {
  it("puts lines back together as paragraphs, with their headings", async () => {
    const { pages, sections } = await read([
      [
        { text: "Growing tomatoes", x: 72, y: 720, size: 24, font: "F2" },
        ...lines(
          [
            "Tomatoes like the sun and need a good deal of water when it is hot out-",
            "side. Plant them about sixty centimetres apart, in soil that lets the",
            "water through.",
          ],
          680
        ),
        ...lines(["Feed them every two weeks from the first flowers on."], 624),
        { text: "2 Watering", x: 72, y: 590, font: "F2" },
        ...lines(["Early in the morning, at the roots."], 570),
        { text: "\x95", x: 72, y: 540 },
        { text: "not on the leaves", x: 84, y: 540 },
        ...lines(["\x95 never at noon"], 526),
      ],
    ])
    assert.deepEqual(pages[0].blocks, [
      { text: "Growing tomatoes", level: 1 },
      {
        text: "Tomatoes like the sun and need a good deal of water when it is hot outside. Plant them about sixty centimetres apart, in soil that lets the water through.",
      },
      { text: "Feed them every two weeks from the first flowers on." },
      { text: "2 Watering", level: 2 },
      { text: "Early in the morning, at the roots." },
      { text: "• not on the leaves" },
      { text: "• never at noon" },
    ])
    assert.deepEqual(
      sections.map(({ title }) => title),
      ["Growing tomatoes", "2 Watering"]
    )
  })

  it("leaves out what every page repeats", async () => {
    const page = (number: number) => [
      { text: "The gardener's handbook", x: 72, y: 760, size: 9 },
      ...lines(
        [
          `This is what page ${number} says, and it says it in one long line of text.`,
        ],
        700
      ),
      { text: `handbook.docx ${number}/5`, x: 72, y: 44, size: 9 },
      { text: `Page ${number} of 5`, x: 280, y: 30, size: 9 },
    ]
    const { pages } = await read([1, 2, 3, 4, 5].map(page))
    assert.deepEqual(textOf(pages[0]), [
      "The gardener's handbook",
      "This is what page 1 says, and it says it in one long line of text.",
      "handbook.docx 1/5",
    ])
    assert.deepEqual(textOf(pages[3]), [
      "This is what page 4 says, and it says it in one long line of text.",
    ])
  })

  it("tells a page number from a number that matters", async () => {
    const page = (number: number) => [
      { text: `Exercise ${number * 2}`, x: 72, y: 760, size: 18 },
      ...lines(["Work out the answer, and write down how you did it."], 700),
      {
        text: number % 2 ? `${number + 10} | Maths` : `Maths | ${number + 10}`,
        x: 72,
        y: 30,
        size: 9,
      },
    ]
    const { pages } = await read([1, 2, 3, 4].map(page))
    assert.deepEqual(
      pages.map((item) => textOf(item).filter((text) => !/^Work/.test(text))),
      [
        ["Exercise 2", "11 | Maths"],
        ["Exercise 4"],
        ["Exercise 6"],
        ["Exercise 8"],
      ]
    )
  })

  it("reads two columns one after the other, and tables row by row", async () => {
    const { pages } = await read([
      [
        ...lines(
          [
            "The left column goes down the whole page,",
            "until its last sentence, which then goes on",
          ],
          700
        ),
        ...lines(["at the top of the right one.", "Then it ends."], 700, {
          x: 320,
        }),
        { text: "Plan", x: 72, y: 600 },
        { text: "Price", x: 200, y: 600 },
        { text: "Basic", x: 72, y: 586 },
        { text: "$5", x: 200, y: 586 },
      ],
    ])
    assert.deepEqual(textOf(pages[0]), [
      "The left column goes down the whole page, until its last sentence, which then goes on at the top of the right one. Then it ends.",
      "Plan | Price",
      "Basic | $5",
    ])
  })

  it("keeps apart what was put on lines of its own", async () => {
    const { pages } = await read([
      [
        ...lines(
          [
            "Write to us at the address below, and say what it is about in the first line of your",
            "letter. We answer within two weeks.",
          ],
          700
        ),
        ...lines(["Town hall", "Harbour Street 1", "Westhaven"], 640),
      ],
    ])
    assert.deepEqual(textOf(pages[0]), [
      "Write to us at the address below, and say what it is about in the first line of your letter. We answer within two weeks.",
      "Town hall\nHarbour Street 1\nWesthaven",
    ])
  })

  it("joins a sentence that goes on, also where every line has another length", async () => {
    const { pages } = await read([
      [
        ...lines(
          [
            "Mountains will allow warm moonlight.",
            "The mill will still fill until all the little lilies illicitly tilt, and",
            "warm women swam among many maroon mammoths, whom we might warm with",
            "milk.",
          ],
          700
        ),
        ...lines(["two eggs", "some milk", "a little salt"], 620),
      ],
    ])
    assert.deepEqual(textOf(pages[0]), [
      "Mountains will allow warm moonlight.\nThe mill will still fill until all the little lilies illicitly tilt, and warm women swam among many maroon mammoths, whom we might warm with milk.",
      "two eggs\nsome milk\na little salt",
    ])
  })

  it("keeps program code as it is", async () => {
    const mono = { font: "F3", size: 10 } as const
    const { pages } = await read([
      [
        ...lines(
          ["The usual way to write a loop in Python, which counts for you:"],
          700
        ),
        { text: "for i in range(3):", x: 72, y: 670, ...mono },
        { text: "print(i)", x: 96, y: 658, ...mono },
        ...lines(
          ["It prints three numbers, starting from zero and not one."],
          630
        ),
      ],
    ])
    assert.equal(textOf(pages[0])[1], "for i in range(3):\n    print(i)")
  })

  it("uses the table of contents that is in the file", async () => {
    const page = (words: string) =>
      lines([words, "with more of the same text on the line below it."], 700)
    const { sections, pages } = await read(
      [page("Beginnings"), page("Something else here"), page("Endings")],
      {
        outline: [
          { title: "Beginnings", page: 1 },
          { title: "The part in the middle", page: 2 },
          { title: "Endings", page: 3 },
        ],
      }
    )
    assert.deepEqual(sections, [
      { title: "Beginnings", level: 1, page: 1 },
      { title: "The part in the middle", level: 1, page: 2 },
      { title: "Endings", level: 1, page: 3 },
    ])
    assert.equal(pages[0].blocks[0].level, 1)
    assert.deepEqual(
      cutPassages({ pages, sections }).map(({ heading }) => heading),
      ["Beginnings", "The part in the middle", "Endings"]
    )
  })

  it("stops when there are too many pages, before reading them", async () => {
    const page = lines(["Text"], 700)
    let asked = 0
    await assert.rejects(
      readPdf(pdfjs, pdfOf([page, page, page]), {
        onPages: (pages) => {
          asked = pages
          throw new UnreadableFile("Too many")
        },
      }),
      refuses(/Too many/)
    )
    assert.equal(asked, 3)
  })

  it("says what is wrong with a file it can't read", async () => {
    await assert.rejects(read([[], [], []]), refuses(/scan/))
    await assert.rejects(
      readPdf(pdfjs, new TextEncoder().encode("%PDF-1.4 and nothing else")),
      refuses(/damaged/)
    )
  })
})

describe("cutting a document into passages", () => {
  const sentence = (n: number) =>
    `Sentence number ${n} is here to take up some room on the page. `
  const long = (count: number, from = 0) =>
    Array.from({ length: count }, (_, index) => sentence(from + index))
      .join("")
      .trim()

  it("keeps each on one page, of a good size, under its heading", () => {
    const pages: Page[] = [
      {
        number: 1,
        blocks: [
          { text: "One", level: 1 },
          { text: long(60) },
          { text: "Two", level: 2 },
          { text: long(10, 100) },
        ],
      },
      { number: 2, blocks: [{ text: "It goes on." }] },
    ]
    const passages = cutPassages({ pages, sections: [] })
    assert.deepEqual(
      passages.map(({ position }) => position),
      passages.map((_, index) => index)
    )
    for (const { content } of passages)
      assert.ok(content.length <= 1700, String(content.length))
    assert.ok(
      passages.slice(0, -1).every(({ content }) => content.length > 250)
    )
    // Cut between sentences, and nothing is lost.
    assert.ok(passages.every(({ content }) => /[.]$/.test(content)))
    const all = passages.map(({ content }) => content).join(" ")
    for (let n = 0; n < 60; n++) assert.ok(all.includes(`number ${n} is`))
    assert.equal(passages[0].heading, "One")
    assert.equal(passages.at(-2)!.heading, "Two")
    assert.deepEqual(
      { page: passages.at(-1)!.page, heading: passages.at(-1)!.heading },
      { page: 2, heading: "Two" }
    )
  })

  it("repeats the names of the columns further down a table", () => {
    const rows = Array.from({ length: 80 }, (_, index) => ({
      text: `Item ${index} | ${"x".repeat(40)} | ${index * 3}`,
      head: "Name | About | Price",
    }))
    const passages = cutPassages({
      pages: [
        { number: 1, blocks: [{ text: "Name | About | Price" }, ...rows] },
      ],
      sections: [],
    })
    assert.ok(passages.length > 1)
    for (const { content } of passages)
      assert.ok(content.startsWith("Name | About | Price\nItem"), content)
  })

  it("cuts text without spaces or sentences too", () => {
    const passages = cutPassages({
      pages: [
        {
          number: 1,
          blocks: [{ text: "a".repeat(5000) }, { text: "字。".repeat(1500) }],
        },
      ],
      sections: [],
    })
    assert.ok(passages.every(({ content }) => content.length <= 1700))
    assert.equal(
      passages.map(({ content }) => content.replace(/\s/g, "")).join("").length,
      8000
    )
  })

  it("shortens a long table of contents to its main parts", () => {
    const sections = Array.from({ length: 50 }, (_, index) => ({
      title: `Heading ${index}`,
      page: index + 1,
      level: index % 10 ? 2 : 1,
    }))
    assert.equal(outlineText(sections, 10_000).split("\n").length, 50)
    assert.equal(outlineText(sections, 300).split("\n").length, 5)
    assert.equal(outlineText([], 300), "")
  })
})
