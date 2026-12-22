# Notion node

The **Notion** node (in the **Databases** group of the node picker) works with pages and databases in your own Notion workspace, through Notion's public API with your own integration token. Clock Work adds no charge.

It can add a page or a database item, query a database, get a page, update a page, add text to a page, and search.

---

## Set up once

### 1. Run the migration

The node and its credential type are two new database values. Apply them once on each database the app uses:

```powershell
npx prisma migrate deploy
```

### 2. Make an integration and copy its token

Notion now calls an integration a **connection**.

1. Open [Notion's developer portal](https://app.notion.com/developers/connections) and press **New connection**. You need to be an owner of the workspace.
2. Choose **API token** as the authentication method and create it.
3. On its **Configuration** tab, allow what your steps need: **Read content** (query, get, search), **Insert content** (add a page or item) and **Update content** (update a page, add text). Ticking all three covers every action.
4. Copy the **API token** from the same tab. It starts with `ntn_` (older ones start with `secret_`).

### 3. Save the token in Clock Work

**Credentials**, **New credential**, **Notion**. Paste the token. Saving asks Notion whose token it is: a wrong one is refused at once, and the workspace's name is kept beside it so two tokens can be told apart. If Notion can't be reached, nothing is checked and the token is saved as it is.

The token is encrypted. It is read inside the step that uses it and never kept in a run's data.

### 4. Share your pages and databases with it

**An integration sees nothing until you share it.** For each page or database your steps use:

1. Open it in Notion.
2. Press **•••** (top right), then **Connections**, then **Add connection**, and pick your integration.

Everything inside that page is included, so sharing one top-level page can cover a whole area. (The developer portal's **Content access** tab does the same from the other side.)

Notion also has *personal access tokens*, which act as you and need no sharing. They have not been tried with this node.

---

## The actions

| Action | Needs | Result (`{{notion.…}}`) |
| --- | --- | --- |
| Add a page or item | A database (or a page to put it in) and a title. Properties and text are optional. | `id`, `url`, `title`, `properties` |
| Query a database | A database. Filters, a sort and a limit are optional. | `results`, `count`, `first`, `hasMore` |
| Get a page | A page | `id`, `url`, `title`, `properties`, `content`, `createdTime`, `lastEditedTime` |
| Update a page | A page, and a new title or properties | `id`, `url`, `title`, `properties`, `changed` |
| Add text to a page | A page and the text, at the end or the start | `id`, `appended` |
| Search | Words in the title (optional), pages or databases, an order and a limit | `results`, `count`, `first`, `hasMore` |

`notion` is the name in **Save the result as**; change it when a workflow has more than one Notion step. To go through what a query or a search found, put steps inside a **For each item** step and give it `{{notion.results}}`.

A property whose name has a space is written `{{notion.first.properties.[Due date]}}`.

### Saying which page or database

- Paste its link (in Notion: **•••** → **Copy link**) or its ID, with or without dashes. A link that opens a page on top of a database (`…&p=…`) means that page in a **Page** box, and the database in a **Database** box.
- Or use a variable: `{{notion.id}}`, `{{notion.first}}` (a whole result works: its ID is used), or `{{item.id}}` inside For each.

### Data sources

Since 2025 Notion keeps a database's items in one or more **data sources**. With one, there is nothing to do. With several, type the name of one in **Data source**; the error lists the names. The ID that Search returns for a database is a data source's, and works in the **Database** box too.

---

## Writing properties

Name each property as the database shows it (capital letters don't matter). The database's own types decide what is sent:

| Type | What to type |
| --- | --- |
| Title | Use the **Title** box |
| Text | Any text, up to 200,000 characters |
| Number | `12` or `1,234.5` |
| Checkbox | `yes` or `no` (`true` and `false` work too) |
| Select | An option's name (no commas) |
| Multi-select | Names separated by commas or new lines, or a list from an earlier step |
| Status | One of the property's existing options |
| Date | `2026-12-31`, `2026-12-31T14:30`, with `Z` or `+05:30` for a time zone. A range is `start/end`. A timestamp works too. |
| URL, email, phone | Text (a URL up to 2,000 characters, the others 200) |
| Relation | Page links or IDs, separated by commas, or results from an earlier step |
| People | Notion user IDs. Names and email addresses don't work. |
| Files | Web addresses of files |
| Formula, rollup, ID, created/edited time or person, button | Can't be set |

Empty values never do anything by accident:

- **Adding:** an empty box is left out. A variable with no value is left out too, and its property is listed in `skipped`.
- **Updating:** an empty box **clears** the property (a checkbox is unticked). A variable with no value **leaves it as it is** and lists it in `skipped`. If every value came out empty, nothing is sent and `changed` is `false`.
- A title variable with no value stops an add; an update keeps the old title.

A page that isn't in a database has only a title to change.

## Reading properties

| Type | Comes back as |
| --- | --- |
| Title, text, URL, email, phone | Text |
| Number | A number, or empty |
| Checkbox | `true` or `false` |
| Select, status | The option's name, or empty |
| Multi-select | A list of names |
| Date | `2026-01-05`, or `2026-01-05/2026-01-09` for a range |
| People | A list of names (an ID where Notion gives no name), so it can't be written straight into another People property |
| Relation | A list of page IDs |
| Files | A list of links. Links to files uploaded into Notion stop working after a while. |
| Formula, rollup | Their value |
| ID | `TASK-7`, or `7` |

---

## Filters and order

Each filter compares one property with a value; **Match all** or **Match any** combines them (there are no groups inside groups).

| Property | Comparisons |
| --- | --- |
| Title, text, URL, email, phone | is, is not, contains, does not contain, starts with, ends with, is empty, is not empty |
| Number, ID | is, is not, greater than, at least, less than, at most, is empty, is not empty |
| Checkbox | is, is not |
| Select, status | is, is not, is empty, is not empty |
| Multi-select, people, relation | contains, does not contain, is empty, is not empty |
| Files | is empty, is not empty |
| Date, created time, edited time | is, before, after, on or before, on or after, is empty, is not empty |

A date value is a date, or `today`, `tomorrow`, `yesterday`, `one week ago`, `one week from now`, `one month ago` or `one month from now`. Formula and rollup properties can't be filtered on.

**A filter whose variable has no value stops the step** rather than matching the wrong items.

**Sort by** takes a property's name, `created_time` or `last_edited_time`. A query brings back 50 items unless you set a limit (up to 500), and `hasMore` says when there were more.

## Search

Search finds pages and databases **by title**, among those shared with the integration. Each result has `id`, `type` (`page` or `database`), `title`, `url`, `createdTime`, `lastEditedTime`, and for a database `databaseId`. It returns 20 results unless you set a limit (up to 100). Something shared a moment ago may not show up yet.

## Page text

**Text** is sent as Notion's [Markdown](https://developers.notion.com/guides/data-apis/working-with-markdown-content): headings, lists, links, code blocks and so on. Separate paragraphs with a blank line. Values from variables become part of the Markdown, so a `#` or `*` in them is read as formatting. When adding text, anything Notion says it could not keep as written is listed in `warnings`.

**Get a page** reads the text back the same way in `content`, up to 100,000 characters; `contentTruncated` says when there was more. Turn off **Read the page's text too** when only properties are needed.

---

## Limits and safety

- **A change is sent once.** When Notion doesn't answer, or fails while answering, a page or some text may or may not have been added, so the step stops and says so instead of adding it twice. Check Notion before running it again.
- **Rate limits are respected.** Notion allows an integration about three requests a second, so requests with the same token are spaced out. When Notion says to slow down, nothing has been done yet, so the request is sent again after the wait Notion asks for: within the step if the wait is short, otherwise on the run's one retry. Most steps take one to three requests; a query takes one more for every further 100 items.
- Notion takes up to 500 KB in one request, and 100 values in one list property. A step keeps up to 2 MB of results; ask for fewer items if a query is larger.
- Free Notion workspaces have a limit on blocks. When it is used up, Notion refuses new content and the step says so.

### When something goes wrong

| The step says | What to do |
| --- | --- |
| Notion could not find that page or database, or the integration has not been given access to it | Share it (step 4 above), and check the link |
| The integration is not allowed to do this | Turn on the capability on its Configuration tab |
| Notion does not accept the integration token | Save a new token under Credentials and choose it in the step |
| There is no property called "…" | Use a name from the list in the message |
| That database has 2 data sources | Fill in **Data source** |

## Sharing

A public workflow hides the database, page, data source, title, text, search words and sort of a Notion step (unless a value is only a `{{variable}}`), and its properties and filters altogether. The token is never part of a workflow.

---

## Tests

```powershell
npm run test:notion
```

They run against a stand-in for Notion's API, so they show what is sent and what is made of the answers, not that Notion accepts it. The API version they and the client use is `2026-12-01`.

## Code map

| File | What it does |
| --- | --- |
| `features/executions/components/notion/config.ts` | Settings, checks, the list of actions, links and IDs, what each action returns |
| `…/notion/client.ts` | The requests: headers, spacing, `Retry-After`, what is retried, errors in plain words, token check |
| `…/notion/properties.ts` | Values to Notion's shapes and back: properties, filters, sorting, results |
| `…/notion/actions.ts` | What each action sends |
| `…/notion/step.ts`, `executor.ts` | The run: checks, the token, what a failure does |
| `…/notion/node.tsx`, `dialog.tsx` | The node and its settings |
| `features/credentials/` | The Notion credential type and its check |
| `prisma/migrations/20261222180000_notion_node/` | Adds `NOTION` to `CredentialType` and `NodeType` |
