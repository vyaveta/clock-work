# Google Docs node

**Google Docs** (in the **Google** group of the node picker) creates, fills in, changes or reads a Google document. It has the usual input, output and red **On error** output. It uses the same Google connection and **Drive access** as the Google Drive step, so there is nothing new to connect: connect Google once and allow Drive.

The classic use: a letter, offer or invoice for each customer. Write one template document with placeholders like `[name]` and `[amount]`, then put **Fill in a template** inside a **For each item** step that goes through the rows of a Google Sheet. Each row gets a document of its own, and `{{doc.url}}` (or `{{doc.pdfUrl}}`) can be emailed with the Gmail step.

## Actions

| Action | Needs | Result |
| --- | --- | --- |
| Create a document | a name; text and folder optional | `id`, `url`, `title` |
| Fill in a template | the template, a name for the copy, placeholders; folder optional | `id`, `url`, `pdfUrl`, `title`, `replaced` |
| Add text to the end | the document, the text; "start on a new line" | `id`, `url` |
| Find and replace | the document, placeholders | `id`, `url`, `replaced` |
| Read a document | the document | `text`, `title`, `id`, `url` |

- The document and the folder are a link or an id, and may be a `{{variable}}`.
- **Placeholders** are exact text: `[name]` is matched with its capitals and brackets, in every place it appears. The text to find is not a variable (a `{{name}}` typed in a document is found as written). What replaces it can hold variables.
- **Fill in a template** copies the template first, so the template is never changed. The copy keeps its formatting.
- Text is plain: formatting is not applied to what is added. Tables in a document are read with a tab between cells.
- `pdfUrl` downloads the document as a PDF for people who can open it.

## Safety and limits

- **A change is asked for once.** When Google does not answer, the document may or may not have been made, so the step stops and says so. A busy answer (429, 5xx) is tried again.
- Text up to 100,000 characters can be added; **Read a document** returns the first 100,000 characters (`truncated` says if there was more).
- The Drive permission lets the step use the documents this Google account can open. Documents it cannot open answer "not found".
- The Docs API and Drive API must be turned on in the Google Cloud project. A step that finds them off says so in plain words.
- Google charges nothing for this.

## Sharing

A public workflow hides the document and folder, the new document's name, the text, and what each placeholder is replaced with, unless it is only a `{{variable}}`. The placeholder's own text (like `[name]`) stays, so the shared workflow still shows what the step does.

## Code map

| File | What it does |
| --- | --- |
| `features/executions/components/google-docs/config.ts` | Settings, checks, outputs |
| `features/executions/components/google-docs/docs-api.ts` | Docs and Drive calls, plain-words errors, reading a document's text |
| `features/executions/components/google-docs/executor.ts` | Fills in variables, builds the request (`buildDocsRequest`), runs it as one step |
| `features/executions/components/google-docs/dialog.tsx`, `node.tsx` | The settings and the canvas card |
