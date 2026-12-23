# Assets and Apify nodes

Two steps, and one fix:

- **Assets** keeps your **pictures, short videos and documents** (a resume, for example) in Clock Work, in **folders**. A workflow step **picks** one, so a schedule can post a new picture or video to Instagram every day without you uploading anything. It can also pick from files you keep **in your own storage or database**, by their links: nothing is uploaded to Clock Work then (see [Your own storage](#your-own-storage)). The same step can **delete** an asset, for example once it has been posted.
- **Apify** runs a **scraper** (an Apify *Actor*) on the internet, waits for it, and gives the next steps what it found as a **list** (jobs, places, search results, web pages). It can also add the list to a Google Sheet.
- **Fix:** a JPEG you upload in an Instagram, Facebook or LinkedIn step now shows in the post preview. See [The preview fix](#the-preview-fix).

Both steps are in the node picker with the usual input, output and red **On error** output. Assets is in the **Social** group of the node picker, and Apify is in **Web & data**.

Nothing here needs a paid service from Clock Work. The Assets page uses the database the app already has, and files in your own storage use none of it. Apify runs on **your own Apify account**, which has a free plan; the token is saved under **Credentials**, and nothing goes in `.env`.

> **Renamed.** Assets was called *Image storage*, and the sidebar page was *Images*. Everything you saved keeps working: workflows that used the Image storage step now show it as **Assets**, set to pick a picture exactly as before, and your pictures are on the **Assets** page.

---

## Assets

### The Assets page

**Assets** is in the sidebar. Add files with **Add files**, or drop them on the page. Up to 20 at a time.

| Kind | What it takes | Limit for one file |
| --- | --- | --- |
| **Pictures** | Any picture your browser can open (JPEG, PNG, WebP, GIF, BMP, AVIF; HEIC in browsers that read it) | 4 MB after shrinking |
| **Videos** | MP4, MOV and WebM | **25 MB** and **60 seconds** |
| **Documents** | PDF, Word (`.doc`, `.docx`) and plain text (`.txt`): a resume, a cover letter, a price list | 4 MB |

An account can keep **150 files, 150 MB and 50 folders** in all. The limits are modest because everything lives in the shared database. A file is checked by what it **is**, not by its name or the type the browser reports: a `.pdf` that is not a PDF is refused.

- **Pictures** are shrunk **in your browser** before they are sent: at most 2048 pixels on the longest side, saved as **JPEG** (the format Instagram takes), and small enough to upload. Where a photo was taken and the camera details are not kept, because the picture is drawn afresh. A transparent picture gets a white background.
- **Videos** are sent as they are, in parts of 3 MB, so a clip is not held back by the size limit of a single request. The browser reads the video's length and size first. A video that is too long or too big is turned down before anything is sent. An upload that is never finished is cleared after an hour.
- **Documents** are kept exactly as they were, and are never shown by the browser itself: a link to one always **downloads** the file. On the page, a document's menu starts with **Details** instead of **Preview**.
- Every file has a **name** and an optional **caption** (up to 2,200 characters, Instagram's limit). The caption is what a post can use as its text: `{{image.caption}}`.
- A badge says whether **Instagram takes it as it is**, or why not. For a picture: taller than 4:5, wider than 1.91:1, under 320 pixels wide, or over 8 MB. For a video: not an MP4 or MOV, or under 3 seconds.
- A badge says how many times a file was **used** and when. **Mark as not used** (in the file's menu) and **Mark all as not used** (top of the page) put files back in the queue.
- Files are **yours alone**. Only the signed-in owner can open one, and nothing in the list is public.

**Filters.** The row of types at the top (**All**, **Pictures**, **Videos**, **Documents**) shows how many there are of each. The folder bar under it filters by folder.

**Each file's menu** (the three dots): **Preview** (**Details** for a document), **Download**, **Edit name, caption and folder**, **Move to folder**, **Mark as used / not used**, **Delete**. Deleting asks first, and it cannot be undone.

### Folders

Folders keep assets together, for example *Instagram posts*, *Reels* and *Resumes*.

- **New folder** makes one. A name is up to 60 characters, and two folders cannot have the same name (capital letters do not make a difference).
- Folders are **flat**: one level, no folders inside folders.
- Choose a folder in the folder bar to see only what is in it. **Add files** then adds to that folder, and so does dropping files on the page.
- While a folder is chosen, **Rename folder** and **Delete folder** appear next to the type filter. Deleting a folder **keeps its files**: they move out of any folder, they are not deleted.
- A file can be moved from its menu (**Move to folder**) or while it is edited.
- A step can be limited to one folder (see below), so *Instagram posts* can be posted from while *Resumes* is never touched.

### Posting a picture a day to Instagram

1. Add some pictures on the **Assets** page, perhaps in a folder, and give them captions.
2. In a workflow, start with a **Schedule** trigger (for example every day at 9:00).
3. Add an **Assets** step. **What to do**: **Pick an asset**. **What to pick**: **Pictures**. **Which one**: **Next unused**.
4. Add an **Instagram** post step. Set the media to **an image link** and put these in it:
   - Image link: `{{image.url}}`
   - Caption: `{{image.caption}}`
5. Save the workflow.

Every run posts the next picture. When every picture has been used, the Assets step **stops with a message** instead of posting a picture twice, unless you switched on **start over**.

**A Reel works the same way.** Choose **Videos** in the Assets step, and in the Instagram step choose **Reel** and put `{{video.url}}` in **Video link**. Instagram wants an MP4 or MOV of 3 to 90 seconds; the clips here are at most 60.

Instagram downloads the file from its link itself, so Clock Work has to run at a **public https address** (the deployed app). See [Links](#links-to-an-asset).

### The Assets step

The first setting is **What to do**.

#### Pick an asset

| Setting | What it does |
| --- | --- |
| **Where it is kept** | **Assets page** (the settings below), or **My own storage** (see [Your own storage](#your-own-storage)). |
| **What to pick** | **Pictures**, **Videos**, **Documents**, or **Any asset**. |
| **Which one** | **Next unused**: the first one, in the order you added them, that no run has used yet. Every run moves on to the next. **Random**: any one, chosen at random each time. **One chosen**: always the same one, which you pick from your assets. |
| **Pick from** | **Every folder**, or one folder. Not for *One chosen*. |
| **When everything has been used, start over** | Only for *Next unused*. Off (default): the step stops with a message. On: it goes back to the one used longest ago, and `restarted` is `true`. |
| **Only assets Instagram accepts** | On by default, for pictures and videos picked as *Next unused* or *Random*. Files Instagram would turn down are skipped, so a post does not fail on the file. Switch it off when the asset goes somewhere else, or to an [Image card](./IMAGE_CARD_NODE.md#your-own-pictures-in-a-shape-instagram-takes) step first, which turns any picture into one Instagram takes. Not for documents. |
| **Count it as used** | For *Random* and *One chosen*. On by default. *Next unused* always counts, because it could not move on otherwise. |
| **Save the result as** | `image`, `video`, `document` or `asset`, by what you pick. You can change it. |

**Results** (`{{image.…}}` if saved as `image`):

| Variable | What it holds |
| --- | --- |
| `url` | The web address of the asset. Put it in a post's image or video link. |
| `caption` | The caption saved with it (empty if it has none). |
| `name` | Its name. |
| `id` | Its ID in your assets. A later Assets step can delete it with this. |
| `kind` | `image`, `video` or `document`. |
| `mimeType` | What the file is, such as `image/jpeg` or `video/mp4`. |
| `width`, `height` | The size in pixels (pictures and videos). |
| `durationSeconds` | The length in seconds (videos). |
| `sizeBytes` | The size in bytes. |
| `folder` | The name of its folder (empty if it has none). |
| `timesUsed` | How many times it has been picked, this time included. |
| `remaining` | Assets not used yet, after this one. |
| `total` | Assets this step could pick from. |
| `restarted` | `true` when every asset had been used and the step started over. |
| `public` | `true` when the address works from the internet, which Instagram needs. |
| `expiresAt` | When the web address stops working. |

`remaining` is handy: an If/Else after the step on `{{image.remaining}}` can email you when the last picture is about to be used.

**A resume.** Add the PDF to **Documents** (perhaps in a *Resumes* folder), then pick it with **One chosen** and use `{{document.url}}` wherever a link to your resume belongs, such as in an email you write. A link to a document **downloads** the file. It works for 8 days.

#### Delete an asset

The step can also **delete** an asset, for example once a post has gone out, or a one-time file has done its job. **Which asset to delete**:

- **The asset from an earlier step**: the asset an earlier Assets step picked. Write its ID, `{{image.id}}` (or whatever that step saves its result as). The ID must be an asset's ID: anything else is refused before anything is deleted.
- **One chosen asset**: one asset you choose in the step. The step deletes it on every run, so it is for a run that happens once.

**Results** (`{{deleted.…}}` if saved as `deleted`):

| Variable | What it holds |
| --- | --- |
| `deleted` | `true` when it was deleted now, `false` when it was already gone. |
| `id` | The ID of the asset. |
| `name` | Its name. |
| `kind` | `image`, `video` or `document`. |

- **Deleting cannot be undone.** The file, its small preview and, for a video, all its parts are removed, and the space is free again at once. The dialog says so.
- An asset that is **already gone** (deleted by hand, or by an earlier run) is **not an error**: the step reports `deleted: false` and the run goes on. That makes a retried run safe.
- Only **your** assets can be deleted. An ID that is someone else's is treated as "already gone".
- A link made earlier for a deleted asset stops working (**404**), so **delete after the post**: put the Delete step after the Instagram step, not before.

**Example: post a picture and clear it away.** Schedule trigger, **Assets** (*Next unused* pictures, saved as `image`), **Instagram** (`{{image.url}}`), then another **Assets** step set to **Delete an asset**, **The asset from an earlier step**, with `{{image.id}}`. Each run posts one picture and removes it. If you would rather keep the pictures, leave the Delete step out: used pictures are only marked as used.

### Your own storage

Set **Where it is kept** to **My own storage** to use files that stay where they are: in a bucket, a shared folder, on your website, or in your own database as a column of links. You give the step links, and **Clock Work keeps no copy**, so the limits of the Assets page (150 files, 150 MB) don't apply.

1. In the **Assets** step, choose **Pick an asset** and **My own storage**.
2. Under **Links to your files**, paste one link per line. For a caption, write it after a `|` sign:

   ```
   https://my-storage.com/beach.jpg | A sunny day at the beach
   https://my-storage.com/sunset.jpg
   ```

3. Press **Check links**. It opens every link the way a run will, and shows what each file is, its size, and whether Instagram takes it, or why the link doesn't work.
4. Choose **Next unused** or **Random**, as on the Assets page. The steps after it use `{{image.url}}` and `{{image.caption}}` as before.

**Which links work.** Any link that opens the file for everyone, without signing in:

| Where the file is | Which link to use |
| --- | --- |
| Your website, Amazon S3, Cloudflare R2, Supabase Storage, Cloudinary and other storage | The public address of the file itself. In a bucket, that means the bucket or the file has to be public. |
| Google Drive | The **share link**, with sharing set to **Anyone with the link**. |
| Dropbox | The **share link** of the file, not of its folder. |
| GitHub | The page of the file in a public repository, or its raw link. |

Drive, Dropbox and GitHub links open a page around the file, so the step turns them into the address of the file itself. **Google Photos** can't be used: it gives pictures no address of their own.

A **signed** link to a private file works for as long as the storage says. It is best made by an earlier step in the same run. A file that gets a new signature every time still counts as the same file.

#### From your own database

A link can be a variable from an earlier step, such as a **Supabase**, **Notion** or **Google Sheet** step:

- **One row:** `{{supabase.row.image_url}} | {{supabase.row.caption}}`. The step uses that file, every time. Use this when your database decides what is next, for example the first row that is not posted yet.
- **All rows:** `{{supabase.rows}}`. Every row gives one file. With **Next unused** the step takes the first row, from the top, whose file it has not used yet, so sort them oldest first and a new row waits its turn.

**Which column of a row is used.** First one named like what the step picks (`image`, `photo`, `picture`, `image_url`, or `video`, or `document`, `file`), then a link that ends like a file (`.jpg`, `.mp4`), then a column named `url` or `link`. Thumbnails and previews come last. A column named `caption` becomes the caption, unless you wrote one after the `|`. A row whose file column is empty is left out. To be sure, give one row's column, as in the first case above.

**Example: post from your own table.** **Schedule** trigger, **Supabase** *Get rows* from your `pictures` table (oldest first, and **How many rows** set higher than the 100 it brings back by itself), **Assets** with `{{supabase.rows}}` and *Next unused*, then **Instagram** with `{{image.url}}` and `{{image.caption}}`. Adding a picture to your table is all it takes to post it.

#### How it differs from the Assets page

| | Assets page | Your own storage |
| --- | --- | --- |
| **What Clock Work keeps** | The file | Your links, in the step's settings, and for *Next unused* a fingerprint of each used link |
| **"Used" is counted** | Per file, for all your workflows | Per step: two workflows can go through the same links |
| **To start again** | **Mark all as not used** on the page | **Mark all as not used** in the step |
| **One file, or one row** | **One chosen**, and it can be counted | Always used, and not counted |
| **Delete an asset** | Yes | No: Clock Work can't erase anything in your storage |
| **`url`** | A link that works for 8 days | Your own link, for as long as it works |
| **`id`, `folder`** | Filled in | Empty |
| **`durationSeconds`, `expiresAt`** | Filled in | Nothing: a file is not downloaded, so a video's length is not known |
| **Needs `NEXT_PUBLIC_APP_URL`** | Yes | No. Instagram downloads from your storage, so this also works while Clock Work runs on your own computer |

#### Rules and limits

- **A link that doesn't work is passed over** and the next one is tried, up to 40 in a run. It stays unused, so it comes up again once it is repaired. The run history names each one and says why.
- Up to **100 links** in the box, or **1,000** from a variable. A link can be 2,048 characters long, a caption 2,200.
- Only the **start** of a file is read (256 KB) to see what it is. It is not downloaded and not kept.
- Links are opened through the same guard as the app's other downloads: never an address inside the server's own network.
- The pictures shown under the box are loaded by your browser straight from your storage.
- A public copy of a workflow **clears the links**, unless the box holds only variables.

### Links to an asset

An asset is private. For a service on the internet to download it, the step makes a **link that opens that one asset and nothing else**:

`https://<your app>/api/assets/public/<asset>/<expires>/<signature>/<name>.jpg`

- The signature covers the asset and the moment the link stops working. A link that was changed, or that has expired, is refused (**403**). An asset that was deleted is **404**.
- A link works for **8 days**: a Delay or an Approval step can wait up to 7 days between the step that picks an asset and the step that posts it.
- The signing key is the app's existing secret (`CREDENTIAL_ENCRYPTION_KEY`, or `BETTER_AUTH_SECRET` if that is not set). **Changing the key stops every link already made.**
- The address of the app comes from **`NEXT_PUBLIC_APP_URL`**. It has to be set. If it is not, the step fails *before* it uses up an asset, and says so.
- When the address is `localhost` or a computer on your own network, the step still works (`public` is `false`), but Instagram cannot reach it. The Instagram step then fails early with a message that says why, instead of Meta's less helpful error.
- A video link answers **range requests**, so a player, or a service that downloads in pieces, can start playing and jump around. A document link always downloads.
- Links are sent with `Cache-Control: private, no-store`, so nothing keeps a copy.

### When an asset is marked as used

The pick and the "used" mark happen in **one step of the run**. A retry or a replay of the same run gets the **same asset** and never uses a second one. The asset **stays marked as used if a later step fails** (for example Instagram refuses it): use **Mark as not used** on the Assets page to post it again.

### If it fails

| The message says | Do this |
| --- | --- |
| "You have no pictures yet" (or videos, documents, or "in the folder …") | Add some on the Assets page, or choose another folder. |
| "All N pictures have been used" | Add more, mark some as not used, or switch on *start over* in the step. |
| "None of your pictures can be posted to Instagram as it is" | Every one is skipped by *Only assets Instagram accepts*. Add one that fits, or switch that off and put an [Image card](./IMAGE_CARD_NODE.md) step in between. |
| "The asset chosen in this step is no longer in your assets" | You deleted it. Choose another in the step. |
| "Choose the asset to use" / "Choose the asset to delete" | *One chosen* has no asset yet. |
| "Say which asset to delete" | The delete step has no ID. Use `{{image.id}}` from an earlier Assets step. |
| "… is not the ID of an asset" | What the step was given is not an asset's ID. Check that the earlier step ran and what it saved the result as. |
| "NEXT_PUBLIC_APP_URL is not set" | Set it to the address Clock Work runs at (see [Setting up](#setting-up-on-a-server)). |
| "Instagram downloads the image from its link, so the link must work from the internet" | The app runs on your computer. Post from the deployed app. |
| "None of the N links could be used" / "The one link that is left can't be used" (own storage) | The reasons follow, one for each file. Press **Check links** in the step. |
| "This link opens a web page, not a file" (own storage) | Open the picture on its own and copy that address. |
| "Google Drive showed a page instead of the file" (own storage) | Set its sharing to **Anyone with the link**. A file over 100 MB can't be used this way. |
| "The file must open for anyone, without signing in" (own storage) | Make the file or its bucket public, or use a signed link. |
| "All N links have been used" (own storage) | Add more, press **Mark all as not used** in the step, or switch on *start over*. |
| "there is no link to use" (own storage) | The variable was empty, or no row had a link. The message says which. |
| "Your assets are full" (when adding) | Delete some: the limit is 150 files or 150 MB. |
| "There is not enough room" (when adding) | The file is bigger than what is left of your 150 MB. Delete some files. |
| "The video is N seconds long" / "is over the 25 MB limit" (when adding) | Trim or compress the video: at most 60 seconds and 25 MB. |
| "That is not a PDF, a Word file … or a plain text file" (when adding) | Documents are PDF, `.doc`, `.docx` and `.txt`. |
| "is not a picture this browser can read" (when adding) | Try a JPEG or PNG. Some formats, such as HEIC, open only in some browsers. |
| "Several videos are being added already" (when adding) | Up to 5 videos can be sent at once. Wait for them to finish. |

---

## Apify

[Apify](https://apify.com) runs ready-made scrapers called **Actors**. The **Apify** step starts one with the input you give it, waits for it to finish, and returns the items it found. Use it to scrape **jobs**, Google Maps places, search results, or the text of web pages, and keep them in a workflow, a Google Sheet, an email or a loop.

### Set up once

1. Open [console.apify.com/settings/integrations](https://console.apify.com/settings/integrations) and sign in. A free account is enough.
2. Under **Personal API tokens**, press **Create a new token**. Name it "Clock Work" so you can find it later. Copy it.
3. In Clock Work: **Credentials**, **New credential**, **Apify** under **Web scraping**. Paste the token and save.

When you save, Clock Work asks Apify whether the token works. A token that Apify refuses is **not saved**, and the form says so. If Apify cannot be reached at that moment, the token is saved and checked again when a step runs.

The token is stored **encrypted**, and only its start and last four characters are shown again. It is sent to Apify in a header and never in an address. It is not written to the run history or to the saved results of a step.

### The Apify step

| Setting | What it does |
| --- | --- |
| **Apify API token** | The saved credential. |
| **Actor** | Which scraper to run: `username/name` (like `apify/website-content-crawler`), the Actor's **Apify Store link**, or its ID. The dialog has **examples** to start from (website text, Google search, Google Maps places, LinkedIn jobs). |
| **Input** | What the Actor should do, as **JSON**. Each Actor lists its input on its Apify page. The dialog tells you whether the JSON is valid and can tidy it up. `{{variables}}` go **inside quotes**, like `"{{item.url}}"`. |
| **Most items** | 1 to 1,000 (default 100). Only this many items are read, and the Actor is asked to stop collecting at this number, where it can. |
| **Keep only these fields** | Optional, comma separated. Smaller results, and a lighter run history. |
| **Cost limit (US dollars)** | Default `1`. Asks Apify to stop the run once it would cost more. **Not every Actor honours it**, so keep the items and the time low too. Empty means no limit. |
| **Stop it after** | 2, 5, 10 (default), 20 or 30 minutes. Apify is given the same time as the run's own time limit, and the step stops waiting a little after it. |
| **Also save the items to a Google Sheet** | See [Saving to a Google Sheet](#saving-to-a-google-sheet). |
| **Save the result as** | `apify` unless you change it. |

**How the input is filled in.** The JSON is read first, and only the **text values** are filled in, so what a variable holds can never change the shape of the input. A text that is exactly one variable keeps the variable's own value: `"{{limit}}"` gives a number if `limit` is a number, and `"{{terms}}"` gives a list if `terms` is a list. Any other text is filled in as text.

**Results** (`{{apify.…}}` if saved as `apify`):

| Variable | What it holds |
| --- | --- |
| `items` | The scraped items, as a **list**. Loop over it with **For each**. |
| `count` | How many items are in the list. |
| `total` | How many items the run saved in all. It can be more than the list holds. |
| `truncated` | `true` when some items were left out of the list, because of your limit or its size. |
| `status` | How the run ended: `SUCCEEDED`. |
| `runId`, `datasetId` | The run's and the dataset's IDs in Apify. |
| `consoleUrl` | A link to the run in the Apify Console. |
| `usageUsd` | What the run cost in US dollars. Just after a run it is an estimate. |
| `savedToSheet` | How many rows were added to the Google Sheet, when saving is on. |

The list is cut to fit when the items are very large (about 900,000 characters in all, and a single item that is longer than 200,000 characters has its long texts shortened). `total` and `truncated` say so, and **a Google Sheet still gets every item that was read**.

### Example: jobs into a sheet

1. **Schedule** trigger, every morning.
2. **Apify** step. Choose **LinkedIn jobs** under examples, change `keyword` and `locations`, and set **Most items** to 25.
3. Switch on **Also save the items to a Google Sheet**. Paste the sheet's link and name a tab (it is made if it does not exist). Under **Skip rows already in the sheet**, enter the field that is different for every job, such as its link, so a job that comes back tomorrow is not added again. Run the step once and read one item in the run history to see its field names: they depend on the Actor.

To email yourself the jobs instead, add a **For each** step with items `{{apify.items}}`, and a **Gmail** step inside it that uses the item's fields, like `{{item.title}}` (again, the names depend on the Actor).

### Saving to a Google Sheet

Needs a connected Google account (**Credentials**, Google) that can edit the sheet.

- The **first row** of the tab names the columns. If the tab is empty, the field names become the first row. If the tab does not exist, it is **made**.
- New rows go **right below the last row under those names**, starting in column A. Notes or leftover cells elsewhere in the tab do not change where they go, and are not written over.
- **Columns** (optional, comma separated) chooses the fields to write and their order. Empty means every field that holds plain text, a number or yes/no, up to 26. Lists and objects are written as JSON text.
- When the tab already has a first row, **its columns decide**: an item's fields that have no column are left out, and the step's result says which.
- **Skip rows already in the sheet** skips an item when that field's column already holds its value, also within one run.
- Values are written **as they are** (`RAW`): text that starts with `=` stays text, so a scraped page can never run as a formula in your sheet. A cell holds up to 49,000 characters.
- The sheet is looked at **before the Actor starts**. A wrong link, a tab you cannot open or a Google account that is not connected fails the step with nothing run and nothing spent.
- Rows are added in chunks of 500. If Google refuses after the Actor ran, the step fails and says why; the rows are **not tried again**, because that could add them twice. Run the workflow again after fixing it: with *Skip rows already in the sheet* set, nothing is doubled.

### How a run goes

Each stage is its own step of the run, so a replay never starts a second Actor:

1. **Start** (`apify-start-…`): checks the sheet, then starts the Actor. Starting is not tried again, because a second start would run and bill the Actor twice. Only "slow down" (429) is tried again. If the answer to the start never arrives, the step fails and says the run **may have started**: look under *Runs* in the Apify Console.
2. **Wait** (`apify-wait-…-N`): checks the run, 25 seconds at a time (Apify answers sooner if the run ends sooner). A check that fails because Apify has a problem is tried again after a 10 second pause, up to 6 in a row. A token that stops working fails at once.
3. **Read** (`apify-items-…`): reads the items. Reading is safe to repeat.
4. **Save** (`apify-sheet-…`, only when saving to a sheet).

If the run **fails, times out or is aborted** on Apify, the step fails with Apify's reason and a link to the run. If it is still running past the longest wait, the step asks Apify to **stop it** and fails.

A run can hold about **1,000 steps**. An Actor that takes a few minutes uses 10 to 20 of them, so inside a **For each** loop keep the list to a few dozen Actors. A loop that would not fit is refused before it starts, or stops after the first item with a message that says so.

### Costs and safety

- The run is billed to **your Apify account**, not to Clock Work. Start with a low **Most items** and the cost limit, check the result, then raise them.
- The Actor's input can hold a **cookie or a password**. They are sent to Apify, but **hidden in the run history** (anything under a name that looks secret, of any kind), and **hidden in public copies** of a workflow (Explore and forks). What you type into the step is kept with the step's settings like every other setting.
- Scraped text is **data, not instructions**: a variable never changes the structure of the input, and sheet values never run as formulas.
- An Actor that needs a login may break the rules of the site it scrapes. Check an Actor's page on the Apify Store before using it.

### If it fails

| The message says | Do this |
| --- | --- |
| "did not accept the API token" | The token was deleted or is wrong. Save a new one under Credentials and choose it in the step. |
| "Actor … was not found" | Check the name. It is `username/name`, like `apify/website-content-crawler`. |
| "rejected the input: …" | Apify's reason follows. Compare the input with the Actor's page. |
| "cannot pay for this" | Your Apify account is out of credit or at its limit. See your usage in the Apify Console. |
| "The Actor run failed: …" | Apify's reason follows, with a link to the run. |
| "ran out of time" / "still running after N minutes, so it was stopped" | Allow a longer wait, or have the Actor do less. |
| "slow down" | Apify limits how fast a token can start runs. Add a **Delay** step inside the loop. |
| "The run may have started" | Look under *Runs* in the Apify Console before running the workflow again. |
| "Google did not let Clock Work open that spreadsheet … Nothing was run" | Check the link, and that the connected Google account can edit the sheet. |
| "Google is not connected" | Connect Google under Credentials. |
| "was deleted" | The token the step uses is gone. Choose another. |

**Hosting limit.** Each check waits up to 25 seconds inside one call of the app. If your host stops a call sooner than that (for example after 10 seconds), lower `POLL_SECONDS` in `features/executions/components/apify/executor.ts`.

---

## The preview fix

When you uploaded a JPEG in an **Instagram**, **Facebook** or **LinkedIn** step, the post preview did not show it. The dialogs gave the preview only the file's name, never an address it could load.

Now the dialogs pass the preview the uploaded picture, which is read through **`/api/files/<id>`**:

- Only the **signed-in owner** can open an uploaded file (401 without a session, 404 for someone else's file).
- Only **picture** types are served: JPEG, PNG, WebP, GIF, AVIF and BMP. Anything else, **SVG included**, is refused (404), because an SVG can carry script.
- The response says what it is (`Content-Type`, `nosniff`), is sandboxed (`Content-Security-Policy: default-src 'none'; sandbox`), and is cached only privately for an hour.

---

## Setting up on a server

1. **`npx prisma migrate deploy`** on every database. It applies, in order:
   - `20261217100000_discord_slack_nodes`: the Discord and Slack node types.
   - `20261217180000_apify_and_image_storage`: the node types `APIFY` and `IMAGE_STORAGE`, and the credential type `APIFY`.
   - `20261217200000_rename_image_storage_to_assets`: renames the node type `IMAGE_STORAGE` to `ASSETS`. **Existing workflows keep their Image storage steps**, which now open as Assets.
   - `20261217220000_execution_limits`: the [execution limits](./EXECUTION_LIMITS.md), which are also applied by this command.
2. Set **`NEXT_PUBLIC_APP_URL`** to the public https address of the app (no trailing slash needed). Assets cannot make links without it.
3. Assets keep their files in the same **MongoDB** database as uploaded files. The collections are `library_images` (one document per asset: the name is from when only pictures were kept, so it was not renamed), `library_chunks` (a video's bytes, in parts), `library_uploads` (videos that are still being added), `library_folders` and `library_link_uses` (fingerprints of the links to people's own storage that a step has used: neither the files nor the links). Indexes are made on first use. Nothing needs to be moved: pictures saved before the rename are in the same place.
4. Apify credentials are saved **without a paid plan**, like every other credential. Pro only raises the runs a day (see `BILLING.md`).
5. **Large videos and your host.** A video is sent in parts of 3 MB, so each request stays under the usual limit of about 4.5 MB for a request body. The existing `/api/files` upload (for the Instagram, Facebook and LinkedIn steps) still accepts 10 MB in one request, which some hosts will not allow.

---

## Rules worth knowing

- Assets are only ever opened by their owner, or through a **signed link** that expires.
- A link to an asset cannot be turned into a link to another asset, or lengthened: change any part and it is refused.
- Only the owner can add, change or delete an asset. Everything is checked on the server, whatever the page sent.
- The Apify token is read **inside** the step that needs it and is never returned from a step: Inngest keeps what a step returns.
- The Actor's name is checked, and every id is checked before it goes into an address.
- Deleting a credential stops every step that uses it until you choose another.
- A public copy of a workflow (Explore, or a fork) **clears** the asset or folder an Assets step was set to, and an asset ID written out in a Delete step (a variable such as `{{image.id}}` stays), so nobody gets a pointer into your assets.

## Code map

| File | What it holds |
| --- | --- |
| `features/assets/lib/` | Limits (`limits.ts`), the kinds of file and how their first bytes tell what they are (`kinds.ts`), the Instagram rules and JPEG size reading (`image-info.ts`), shrinking a picture in the browser (`prepare-image.ts`), names for sizes and addresses |
| `features/assets/server/db.ts` | The MongoDB collections and their indexes |
| `features/assets/server/store.ts` | Listing, adding a picture or a document, reading bytes, editing, moving, marking as used, picking and deleting |
| `features/assets/server/folders.ts` | Creating, renaming and deleting folders |
| `features/assets/server/uploads.ts` | Adding a video in parts: start, each part, finish, and clearing unfinished uploads |
| `features/assets/server/serve.ts` | Sending a file whole or in a range, and download names |
| `features/assets/server/public-link.ts` | The signed, expiring links |
| `features/assets/lib/links.ts` | Own storage: reading the box, links from variables and rows, share links, telling a signed file from another |
| `features/assets/server/link-check.ts` | Own storage: what the file behind a link is, from its first bytes, and why it can't be used |
| `features/assets/server/link-pick.ts`, `link-uses.ts` | Own storage: which link is next, and which ones a step has used |
| `features/assets/components/links-field.tsx` | Own storage: the box, the small pictures and **Check links** |
| `features/assets/server/routers.ts` | The tRPC calls the Assets page uses (`trpc.assets.*`) |
| `app/api/assets/…` | Adding a picture or a document, the three video upload calls, opening your own file, and the signed public link |
| `features/assets/components/`, `app/(dashboard)/(rest)/assets/` | The Assets page: filters, folder bar, cards, upload, and the dialogs |
| `features/files/lib/`, `app/api/files/[id]/`, `features/files/components/uploaded-image.tsx` | The preview fix, and the check for an address that works from the internet (`app-url.ts`) |
| `features/executions/components/assets/` | Settings (`config.ts`), picking and deleting (`executor.ts`), the editor (`dialog.tsx`, `node.tsx`) |
| `features/executions/components/apify/api.ts` | The Apify calls: start, check, stop, read; and filling the input in |
| `features/executions/components/apify/sheet-save.ts` | Adding items to a Google Sheet |
| `features/executions/components/apify/mask.ts` | Hiding secrets in the recorded input and in public copies |
| `features/executions/components/apify/` (the rest) | Settings and checks (`config.ts`), running the step (`executor.ts`), the editor (`dialog.tsx`, `node.tsx`) |
| `features/credentials/` | The Apify credential: type and logo, the form and its steps, checking the token when it is saved |
| `features/explore/server/public-data.ts` | What a public copy of a workflow clears (the asset choice, links to your own storage, secrets in an Actor input) |

Also: the node types `APIFY` and `ASSETS` and the credential type `APIFY` in `prisma/schema.prisma`, and the usual node registrations (`executor-registry.ts`, `node-components.ts`, `node-selector.tsx`, `node-labels.ts`, the history files, `lib/workflow-variables.ts`).

The own-storage part has tests that need no internet and no database:

```powershell
npm run test:assets
```
