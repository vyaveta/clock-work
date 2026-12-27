/** People's own sidebars, and the pages an admin hid: run with `npm run test:sidebar`. */
import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { describe, it } from "node:test"
import type { NavItem } from "@/components/layout/nav-items"
import { isFolder, sidebarFor } from "@/components/layout/sidebar-lists"
import { FOCUSES, openFocuses } from "@/features/welcome/lib/focus"
import {
  addFolder,
  addSection,
  arrange,
  AWAY,
  changeSection,
  FOOT,
  groupsOf,
  homeIn,
  layoutShape,
  movePage,
  NOTHING_SAVED,
  placeOf,
  readSaved,
  removeSection,
  renamePage,
  setFavourite,
  stepFavourite,
  stepPage,
  stepSection,
  templateFor,
  withHidden,
  without,
  type Layout,
  type Saved,
} from "./lib/layout"
import { hiddenBy, isHidden } from "./lib/hidden"
import { HIDEABLE_IDS, pagesOf } from "./lib/pages"

const ASSETS = "/assets"
const EXPLORE = "/explore"
const EMAILS = "/emails"
const LEARNING = "/campaigns/learning"
const FILES = "/campaigns/learning/files"

const everyPage = ({ sections, away }: Layout) =>
  [...sections.flatMap(({ pages }) => pages), ...away].map(({ page }) => page)
const pagesIn = (layout: Layout, id: string) =>
  (id === AWAY
    ? layout.away
    : layout.sections.find((one) => one.id === id)!.pages
  ).map(({ page }) => page)
const saved = ({ favourites, sections, away }: Layout): Saved => ({
  favourites,
  arranged: { sections, away },
})
const reload = (layout: Layout, isAdmin = false) =>
  arrange(saved(layout), "everything", isAdmin)
const start = () => templateFor("everything", false)

/** Every page is somewhere, and in one place only. */
const isWhole = (layout: Layout, isAdmin = false) => {
  assert.deepEqual(
    everyPage(layout).sort(),
    pagesOf(isAdmin)
      .map(({ url }) => url)
      .sort()
  )
  assert.ok(layoutShape.safeParse(layout).success)
}

describe("the template as someone's sidebar", () => {
  for (const { id } of FOCUSES)
    it(`is drawn as it is written down: ${id}`, () => {
      const drawn = groupsOf(templateFor(id, false))
      const simple = (
        entry: ReturnType<typeof groupsOf>[number]["entries"][number]
      ) =>
        isFolder(entry)
          ? [entry.title, entry.icon, entry.isOpen, entry.items.map(look)]
          : look(entry)
      const look = ({ title, url, icon, tab }: NavItem) => [
        title,
        url,
        icon,
        tab,
      ]
      assert.deepEqual(
        drawn
          .slice(0, -1)
          .map(({ label, entries }) => [label, entries.map(simple)]),
        sidebarFor(id).groups.map(({ label, entries }) => [
          label,
          entries.map(simple),
        ])
      )
    })

  it("has every page somewhere, and the admin's only for an admin", () => {
    for (const isAdmin of [true, false])
      for (const { id } of FOCUSES) isWhole(templateFor(id, isAdmin), isAdmin)
    assert.ok(everyPage(templateFor(null, true)).includes("/admin"))
    assert.ok(!everyPage(templateFor(null, false)).includes("/admin"))
  })
})

describe("a saved sidebar and the pages there are now", () => {
  it("is the template while nothing was moved, whatever is a favourite", () => {
    const layout = arrange(
      { favourites: [ASSETS], arranged: null },
      "jobs",
      false
    )
    assert.deepEqual(layout, {
      ...templateFor("jobs", false),
      favourites: [ASSETS],
    })
  })

  it("comes back as it was left", () => {
    let layout = addSection(start(), "mine", "Mine")
    layout = movePage(layout, EXPLORE, "mine")
    layout = movePage(layout, ASSETS, "mine", EXPLORE)
    layout = movePage(layout, EMAILS, AWAY)
    layout = setFavourite(layout, FILES, true)
    layout = renamePage(layout, ASSETS, "Pictures")
    assert.deepEqual(reload(layout), layout)
    isWhole(layout)
  })

  it("puts a page that is new since then where the template has it", () => {
    const layout = start()
    const before = {
      ...layout,
      sections: layout.sections.map((one) => ({
        ...one,
        pages: one.pages.filter(({ page }) => page !== ASSETS),
      })),
    }
    assert.deepEqual(reload(before), layout)
    // Its section was removed: it comes back for the new page, above the foot.
    const without = removeSection(before, "automation")
    const next = reload(without)
    assert.deepEqual(pagesIn(next, "automation"), [ASSETS])
    assert.equal(next.sections.at(-1)!.id, FOOT)
    isWhole(next)
  })

  it("puts away a new page that the template has no place for", () => {
    const layout = start()
    const before = {
      ...layout,
      away: layout.away.filter(({ page }) => page !== FILES),
    }
    assert.ok(pagesIn(reload(before), AWAY).includes(FILES))
  })

  it("leaves out pages that are gone, and ones that are there twice", () => {
    const layout = start()
    const broken: Layout = {
      favourites: ["/gone", ASSETS, ASSETS],
      sections: [
        ...layout.sections.map((one) => ({
          ...one,
          pages: [{ page: "/gone" }, ...one.pages, ...one.pages],
        })),
        layout.sections[0],
      ],
      away: [...layout.away, { page: "/also-gone" }],
    }
    assert.deepEqual(reload(broken), { ...layout, favourites: [ASSETS] })
  })

  it("doesn't let anyone but an admin keep an admin's page", () => {
    const layout = templateFor("everything", true)
    const starred = setFavourite(layout, "/admin", true)
    const next = reload(starred)
    isWhole(next)
    assert.deepEqual(next.favourites, [])
  })

  it("reads what can't be read as nothing saved", () => {
    for (const value of [null, undefined, 1, "x", {}, { favourites: "x" }])
      assert.deepEqual(readSaved(value), NOTHING_SAVED)
    const own = saved(start())
    assert.deepEqual(readSaved(JSON.parse(JSON.stringify(own))), own)
  })
})

describe("arranging it", () => {
  it("steps a page through its section and into the next", () => {
    let layout = start()
    const [first, second] = pagesIn(layout, "automation")
    layout = stepPage(layout, first, 1)
    assert.deepEqual(pagesIn(layout, "automation").slice(0, 2), [second, first])
    layout = stepPage(layout, first, -1)
    assert.deepEqual(layout, start())
    // The first of all stays where it is.
    assert.deepEqual(stepPage(layout, first, -1), layout)

    const last = pagesIn(layout, "automation").at(-1)!
    const down = stepPage(layout, last, 1)
    const next = layout.sections[1].id
    assert.equal(pagesIn(down, next)[0], last)
    assert.deepEqual(stepPage(down, last, -1), layout)
    isWhole(down)
  })

  it("moves sections and favourites, and stops at the ends", () => {
    const layout = start()
    const ids = ({ sections }: Layout) => sections.map(({ id }) => id)
    const moved = stepSection(layout, ids(layout)[0], 1)
    assert.deepEqual(ids(moved).slice(0, 2), ids(layout).slice(0, 2).reverse())
    assert.deepEqual(ids(stepSection(layout, ids(layout)[0], -1)), ids(layout))
    const starred = setFavourite(
      setFavourite(layout, ASSETS, true),
      FILES,
      true
    )
    assert.deepEqual(stepFavourite(starred, FILES, -1).favourites, [
      FILES,
      ASSETS,
    ])
    assert.deepEqual(stepFavourite(starred, FILES, 1), starred)
    assert.deepEqual(setFavourite(starred, ASSETS, true), starred)
  })

  it("makes a folder of pages from anywhere, above the foot", () => {
    const made = addFolder(start(), "mine", "Work", [ASSETS, EXPLORE, FILES])
    assert.deepEqual(pagesIn(made, "mine"), [ASSETS, EXPLORE, FILES])
    assert.equal(made.sections.at(-2)!.id, "mine")
    assert.equal(made.sections.at(-1)!.id, FOOT)
    isWhole(made)
    assert.deepEqual(reload(made), made)
    const folder = groupsOf(made)
      .flatMap(({ entries }) => entries)
      .find((one) => isFolder(one) && one.id === "mine")
    assert.ok(folder && isFolder(folder) && folder.isOpen)
    assert.equal(folder.items.length, 3)
  })

  it("puts the pages of a removed section away", () => {
    const layout = start()
    const next = removeSection(layout, "automation")
    for (const page of pagesIn(layout, "automation"))
      assert.equal(placeOf(next, page)?.id, AWAY)
    isWhole(next)
    isWhole(reload(next))
    assert.deepEqual(reload(next), next)
  })

  it("draws a folder, an empty section and a name of one's own", () => {
    let layout = addSection(start(), "mine", "Mine")
    assert.ok(!groupsOf(layout).some(({ id }) => id === "mine"))
    layout = movePage(renamePage(layout, ASSETS, "  Pictures "), ASSETS, "mine")
    assert.equal(
      groupsOf(layout).find(({ id }) => id === "mine")!.entries[0].title,
      "Pictures"
    )
    const folded = groupsOf(changeSection(layout, "mine", { fold: "closed" }))
    const folder = folded
      .flatMap(({ entries }) => entries)
      .find((one) => isFolder(one) && one.id === "mine")
    assert.ok(folder && isFolder(folder) && !folder.isOpen)
    assert.deepEqual(renamePage(layout, ASSETS, "").sections.at(-2)!.pages, [
      { page: ASSETS },
    ])
  })
})

describe("pages an admin hid", () => {
  it("takes the parts of a campaign, and what belongs to a page, along", () => {
    assert.equal(hiddenBy(`${FILES}/one`, [LEARNING]), LEARNING)
    assert.equal(hiddenBy(LEARNING, [FILES]), undefined)
    for (const { url, also = [] } of pagesOf(true))
      for (const one of also) assert.ok(isHidden(`${one}/someone`, [url]), one)
    assert.ok(isHidden("/people/someone", [EXPLORE]))
    assert.ok(isHidden("/campaigns/quests?tab=timeline", ["/campaigns/quests"]))
    // Only a whole part of an address counts.
    assert.ok(!isHidden("/emailsx", [EMAILS]))
    for (const open of [
      "/settings",
      "/settings/sidebar",
      "/profile",
      "/billing",
      "/admin",
      "/signin",
    ])
      assert.ok(!isHidden(open, HIDEABLE_IDS), open)
  })

  it("is nowhere in a sidebar, its favourites or its folders", () => {
    let layout = setFavourite(setFavourite(start(), FILES, true), ASSETS, true)
    layout = movePage(layout, FILES, "automation")
    const seen = without(layout, [LEARNING, EMAILS])
    assert.deepEqual(seen.favourites, [ASSETS])
    const drawn = JSON.stringify(groupsOf(seen))
    for (const page of [LEARNING, FILES, EMAILS]) {
      assert.ok(!everyPage(seen).includes(page), page)
      assert.ok(!drawn.includes(`"${page}"`), page)
    }
  })

  it("is back where it was once it is shown again", () => {
    const layout = setFavourite(
      setFavourite(start(), EMAILS, true),
      ASSETS,
      true
    )
    const hidden = [EMAILS, LEARNING]
    // Nothing moved in between.
    assert.deepEqual(
      reload(withHidden(without(layout, hidden), layout, hidden)),
      layout
    )
    // Something else moved in between.
    const changed = movePage(
      without(layout, hidden),
      EXPLORE,
      "automation",
      "/credentials"
    )
    const next = reload(withHidden(changed, layout, hidden))
    assert.deepEqual(next.favourites, layout.favourites)
    assert.deepEqual(
      pagesIn(next, "automation").filter((page) => page !== EXPLORE),
      pagesIn(layout, "automation")
    )
    assert.equal(placeOf(next, LEARNING)?.id, placeOf(layout, LEARNING)?.id)
    // Its section went in between: it isn't lost.
    const gone = removeSection(without(layout, hidden), "automation")
    isWhole(reload(withHidden(gone, layout, hidden)))
  })

  it("never opens one first", () => {
    const layout = templateFor("learning", false)
    assert.equal(homeIn("learning", layout, []), LEARNING)
    const hidden = [LEARNING]
    const home = homeIn("learning", without(layout, hidden), hidden)
    assert.ok(!isHidden(home, hidden))
    const all = homeIn("learning", without(layout, HIDEABLE_IDS), HIDEABLE_IDS)
    assert.equal(all, "/settings")
  })

  it("isn't what someone new can choose", () => {
    assert.deepEqual(
      openFocuses([]),
      FOCUSES.map(({ id }) => id)
    )
    assert.ok(!openFocuses([LEARNING]).includes("learning"))
    assert.ok(openFocuses(HIDEABLE_IDS).includes("everything"))
  })
})

describe("the pages themselves", () => {
  const ROOT = "app/(dashboard)"
  const pages = readdirSync(ROOT, { recursive: true, encoding: "utf8" })
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => file.endsWith("page.tsx"))
    .map((file) => ({
      path: `/${file.replace(/^\([^)]*\)\//, "").replace(/\/?page\.tsx$/, "")}`,
      source: readFileSync(`${ROOT}/${file}`, "utf8"),
    }))
  /** Never hidden, so there is nothing for them to ask. */
  const OPEN = /^\/(settings|profile|billing|admin|browser)(\/|$)/

  it("asks before opening, on every page that can be hidden", () => {
    assert.ok(pages.length > 30)
    for (const { path, source } of pages) {
      const asked = [...source.matchAll(/requirePage\("([^"]+)"\)/g)]
      if (OPEN.test(path)) {
        assert.equal(asked.length, 0, path)
        assert.ok(!isHidden(path, HIDEABLE_IDS), path)
        continue
      }
      assert.ok(asked.length, `${path} doesn't ask`)
      // It asks about the closest page to it that can be hidden.
      const closest = HIDEABLE_IDS.filter((page) =>
        isHidden(path, [page])
      ).sort((a, b) => b.length - a.length)[0]
      assert.ok(closest, `${path} can't be hidden`)
      for (const [, page] of asked) {
        assert.ok(isHidden(page, [closest]), `${path} asks about ${page}`)
        // An id in the address is not a page.
        assert.ok(!page.includes("["), path)
      }
    }
  })

  it("has a page for everything that can be hidden or put in a sidebar", () => {
    for (const { url } of pagesOf(true))
      assert.ok(
        pages.some(({ path }) => path === url.split("?")[0]),
        url
      )
    for (const id of HIDEABLE_IDS)
      assert.ok(
        pagesOf(false).some(({ url }) => url === id),
        id
      )
  })
})
