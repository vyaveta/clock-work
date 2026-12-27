import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import { describe, it } from "node:test"
import { CAMPAIGNS, CAMPAIGN_PAGES } from "@/components/layout/campaigns"
import {
  APPROVALS,
  BROWSER,
  CREDENTIALS,
  EXPLORE,
  WORKSPACE,
  type NavItem,
} from "@/components/layout/nav-items"
import {
  isFolder,
  openItem,
  showsRuns,
  sidebarFor,
} from "@/components/layout/sidebar-lists"
import { LANGUAGES_PAGE } from "@/features/languages/lib/pages"
import { CODEBASES_PAGE, FILES_PAGE } from "@/features/pika/lib/guides"
import { FOCUSES, homeOf, readFocus, type Focus } from "./lib/focus"

const pathOf = ({ url }: NavItem) => url.split("?")[0]
const listsOf = (focus: Focus) => {
  const entries = sidebarFor(focus).groups.flatMap((group) => group.entries)
  const folders = entries.filter(isFolder)
  const shown = entries.filter((entry): entry is NavItem => !isFolder(entry))
  return {
    shown,
    folders,
    all: [...shown, ...folders.flatMap(({ items }) => items)],
  }
}

describe("the choices", () => {
  it("reads a saved one, and nothing else", () => {
    assert.equal(readFocus("learning"), "learning")
    for (const other of ["Learning", "", null, undefined, 1, "removed"])
      assert.equal(readFocus(other), null)
  })

  it("starts everyone on a page that is there", () => {
    assert.equal(homeOf("learning"), "/campaigns/learning")
    assert.equal(homeOf(null), "/workflows")
    for (const { id, home } of FOCUSES)
      assert.ok(existsSync(`app/(dashboard)/(rest)${home}/page.tsx`), id)
  })
})

describe("the sidebar for each choice", () => {
  for (const { id, home } of FOCUSES)
    it(`has every page once: ${id}`, () => {
      const { all, shown } = listsOf(id)
      const urls = all.map(({ url }) => url)
      assert.equal(new Set(urls).size, urls.length)
      for (const page of [...WORKSPACE, APPROVALS, EXPLORE, ...CAMPAIGNS])
        assert.ok(urls.includes(page.url), page.title)
      // Only for admins, who get it beside the admin panel.
      assert.ok(!urls.includes(BROWSER.url))
      for (const item of all)
        assert.ok(
          existsSync(`app/(dashboard)/(rest)${pathOf(item)}/page.tsx`),
          item.url
        )
      // Everything someone may come for needs keys.
      assert.ok(shown.includes(CREDENTIALS))
      assert.ok(shown.some((item) => item.url === home))
    })

  it("leads with the parts of the Learning campaign for learners", () => {
    const [first, second] = sidebarFor("learning").groups
    assert.deepEqual(
      first.entries.map((entry) => entry.title),
      ["Plans", "Languages", "Files", "Codebases"]
    )
    assert.deepEqual(
      first.entries.map((entry) => !isFolder(entry) && entry.url),
      ["/campaigns/learning", LANGUAGES_PAGE, FILES_PAGE, CODEBASES_PAGE]
    )
    assert.deepEqual(
      second.entries.map((entry) => entry.title),
      ["Credentials", "More tools"]
    )
    const [more] = listsOf("learning").folders
    assert.equal(more.isOpen, false)
    assert.deepEqual(
      more.items.map(({ title }) => title),
      [
        "Job Search",
        "Life Quests",
        "Workflows",
        "Executions",
        "Approvals",
        "Assets",
        "Sent emails",
        "Explore",
      ]
    )
  })

  it("names the pages of a campaign as the header does, or as its own buttons", () => {
    const { shown } = listsOf("jobs")
    for (const [url, title] of Object.entries(CAMPAIGN_PAGES)) {
      const item = [...shown, ...listsOf("learning").shown].find(
        (one) => one.url === url
      )
      assert.ok(item, url)
      // The page's button says "Review drafts", where the header says "Drafts to review".
      if (url !== "/campaigns/jobs/prepared") assert.equal(item.title, title)
    }
  })

  it("stays as it was for people who want all of it", () => {
    const { groups } = sidebarFor("everything")
    assert.deepEqual(
      groups.map(({ label, entries }) => [
        label,
        entries.map(({ title }) => title),
      ]),
      [
        [
          "Workspace",
          [
            "Workflows",
            "Credentials",
            "Assets",
            "Executions",
            "Sent emails",
            "Approvals",
            "Campaigns",
          ],
        ],
        ["Community", ["Explore"]],
      ]
    )
    assert.equal(listsOf("everything").folders[0].isOpen, true)
  })

  it("counts runs only for people who see their workflows", () => {
    const counts = FOCUSES.filter(({ id }) => showsRuns(sidebarFor(id).groups))
    assert.deepEqual(
      counts.map(({ id }) => id),
      ["automation", "jobs", "everything"]
    )
  })
})

describe("the item of the page that is open", () => {
  const titled = (focus: Focus, path: string, tab: string | null = null) =>
    openItem(listsOf(focus).all, path, tab)?.title

  it("is the closest one", () => {
    assert.equal(titled("learning", "/campaigns/learning"), "Plans")
    assert.equal(titled("learning", "/campaigns/learning/a-plan"), "Plans")
    assert.equal(titled("learning", LANGUAGES_PAGE), "Languages")
    assert.equal(titled("learning", `${FILES_PAGE}/one`), "Files")
    assert.equal(titled("jobs", "/campaigns/jobs/prepared"), "Review drafts")
    assert.equal(titled("jobs", LANGUAGES_PAGE), "Learning")
    assert.equal(titled("everything", LANGUAGES_PAGE), "Learning")
    assert.equal(titled("learning", "/people/someone"), "Explore")
    assert.equal(titled("learning", "/workflowsx"), undefined)
    assert.equal(titled("learning", "/profile"), undefined)
  })

  it("follows the tab of a page that has them", () => {
    const quests = "/campaigns/quests"
    assert.equal(titled("goals", quests), "Today")
    assert.equal(titled("goals", quests, "today"), "Today")
    assert.equal(titled("goals", quests, "quests"), "Quests")
    assert.equal(titled("goals", quests, "timeline"), "Timeline")
    // Its settings have no item of their own, and are not today's list either.
    assert.equal(titled("goals", quests, "settings"), undefined)
    // Another page's tab says nothing here.
    assert.equal(titled("everything", quests, "timeline"), "Life Quests")
    assert.equal(titled("goals", "/campaigns/learning", "words"), "Learning")
  })
})
