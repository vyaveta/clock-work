# Image card node

**Image card** turns text into a **picture that is ready to post**: a headline, a quote, a big number, a list, or a photo in the right shape. Put an AI step before it and an Instagram step after it, and a workflow writes, designs and posts a new picture by itself.

It is in the **Social** group of the node picker, with the usual input, output and red **On error** output.

**It is free, for you and for the people who use your app.** Clock Work draws the picture itself, on its own server. There is no AI picture service, no account, no key and no credential, and nothing is stored: the picture's web address holds the card.

---

## Set up once

1. Run the migration that adds the node's type, on every database:

   ```powershell
   npx prisma migrate deploy
   ```

2. **`NEXT_PUBLIC_APP_URL`** has to be set to the address the app runs at, as for [Assets](./ASSETS_AND_APIFY_NODES.md#links-to-an-asset). Instagram and Facebook download the picture themselves, so posting needs a **public https address**.

That is all. `sharp`, which makes the JPEG, came with Next.js already and is now listed in `package.json` as well. Its engine is a different file on each system, so install the packages on the server itself with `npm ci` instead of copying `node_modules` from another computer. Hosts such as Vercel do this for you. On a server without the right one, only Image cards fail; every other step still runs.

---

## What it makes

| Choice | What is on the card | Room for |
| --- | --- | --- |
| **Headline** | A headline, with an optional sentence under it | 220 and 320 characters |
| **Quote** | A quote mark, the quote, and who said it | 500 and 80 |
| **Big number** | One number or a very short text, very large, and what it means | 16 and 200 |
| **List** | A title and numbered items | 120, and up to 10 items (1,000 characters together) |
| **Photo** | A photo in the shape you choose, with optional words on it | 160 |

Every card can have a line **at the bottom** (your handle or website), and most a **small line above** the main words, up to 60 characters each. The words are made **as large as fits**, so a short headline is huge and a long one is still readable.

**Shapes**

| Shape | Pixels | For |
| --- | --- | --- |
| **Portrait** 4:5 | 1080 × 1350 | Instagram and Facebook feed |
| **Square** 1:1 | 1080 × 1080 | Works everywhere |
| **Story** 9:16 | 1080 × 1920 | Stories and status. **Too tall for an Instagram post.** The words stay clear of the app's own buttons at the top and bottom |
| **Wide** 1.91:1 | 1200 × 630 | LinkedIn, X and link previews |

**Looks:** Midnight, Paper, Sunset, Poster, Forest, Blush, Terminal and Plain. Each has its own colours, fonts and background. **Use my own colours** swaps in your brand's background, text and accent colour; the dialog warns you when the text would be hard to read.

**A photo behind the words** works with every layout. It is tinted with the card's colour, so words that can be read on the plain card can be read on any photo.

The result is always a **JPEG**, the only format Instagram takes.

---

## Examples

### A quote a day on Instagram

1. **Schedule** trigger, every day at 9:00.
2. An **AI** step (Gemini and Groq have free keys): *"Write one short, original line of encouragement for people who run a small business. Only the line, no quotation marks."*
3. **Image card**: **Quote**, with the AI step's text as the quote, `@yourname` at the bottom, and a look you like.
4. **Instagram** post: image link `{{card.url}}`, and a caption of your own.

Every run makes a new picture. AI text often comes as Markdown: `**bold**`, `#` and links are cleaned up, and quote marks around the whole quote are taken off, because the card draws its own.

### This week's stories as one picture

1. **Schedule** trigger, every Friday.
2. **RSS Read** of your blog or a news feed.
3. **Image card**: **List**, title *This week*, and the feed's list of articles (for example `{{rss.items}}`) as the items. A variable that holds a **list** becomes one line per item; of an article or a table row, its `title`, `name` or `text` is used. Only the first 10 items are drawn, and the run history says so.

### Your own pictures, in a shape Instagram takes

1. An [Assets](./ASSETS_AND_APIFY_NODES.md) step that picks the next picture, from the Assets page or **from your own storage**. Switch off *Only assets Instagram accepts* there.
2. **Image card**: **Photo**, with `{{image.url}}` as the link.
3. **Instagram** post with `{{card.url}}`, and `{{image.caption}}` as the caption.

A PNG, a WebP, or a picture that is too tall or too wide now posts. **Fill the card** cuts the photo to the shape, around the part people look at; **Show all of it** keeps the whole photo and puts a blurred copy of it behind.

---

## Settings

| Setting | What it does |
| --- | --- |
| **What to make** | The layout. Words you typed stay when you switch. |
| **The words** | Text, `{{variables}}`, or both. The variables below the fields go into the field you used last. |
| **Shape**, **Look** | See above. |
| **Use my own colours** | Three colours, picked or typed as codes (`#1d4ed8`). |
| **The photo** / **Photo behind the words** | A link, or a variable such as `{{image.url}}` from an Assets step. |
| **Save the result as** | `card` unless you change it. |

The **preview** is drawn by the server exactly as the run will draw it. Sample words and a sample photo stand in for what is missing or only known when the workflow runs, and a variable inside a text is shown by its name. When there is nothing left to fill in, **Save this picture** downloads it, so the dialog is also a quick way to make a one-off picture.

## Results

`{{card.…}}` if saved as `card`:

| Variable | What it holds |
| --- | --- |
| `url` | The web address of the picture. Put it in a post's image link. |
| `alt` | What the picture says, for people who can't see it. |
| `name` | A file name made from its words, such as `five-habits.jpg`. |
| `width`, `height` | The size in pixels. |
| `mimeType` | Always `image/jpeg`. |
| `sizeBytes` | The size in bytes, usually 50 to 600 KB. |
| `public` | `true` when the address works from the internet, which Instagram needs. |

---

## The web address

`https://<your app>/api/cards/<card>/<signature>/<name>.jpg`

- **The address is the card.** Its words, look, shape and photo link are packed into `<card>`, and the picture is drawn when somebody opens it. There is no file and no database row, so cards never fill anything up.
- **It does not expire** and keeps giving the same picture. It stops working only when the signing key (`CREDENTIAL_ENCRYPTION_KEY`, or `BETTER_AUTH_SECRET` if that is not set) is changed.
- **Only this app can make one.** The signature covers the whole card: change one character and the answer is 404. So nobody can use your server to draw other things.
- **It is not a secret.** Anyone who has the address sees the picture, and could unpack its words and the link of its photo. Don't put anything on a card that is not meant to be seen.
- It is at most 2,048 characters long, because some services refuse longer ones. The fullest list takes about half of that. A very long photo link can use up the rest; the step then says so.
- Browsers and the network in between may keep the picture for a year. The server keeps the last 24 it drew in memory, because a service often asks twice.

## Photos

- From any public address: your website, S3, Cloudflare R2, Supabase Storage, Cloudinary, a GitHub file, or a Google Drive or Dropbox file that anyone with the link can open.
- From the **Assets page**, through an Assets step. Such a card keeps working after the 8 days the asset's own link lasts, for as long as the asset is there.
- JPEG, PNG, WebP, GIF (the first frame) and AVIF, up to **15 MB** and **50 megapixels**. Not HEIC (iPhone photos) and not SVG.
- The photo is **not copied**. It is read again whenever the card is drawn anew. If it is gone by then, a card with words is drawn on its look's own background, and a **Photo** card answers 404.

## Words

- **Markdown** marks, invisible characters, double spaces and the bullets Word copies along are taken off. "Bold" letters that people paste into posts (𝗹𝗶𝗸𝗲 𝘁𝗵𝗶𝘀) become plain ones, in the look's own font. Line breaks are kept in a headline and a quote.
- **Too long:** supporting text (the sentence, the name, the small lines) is **cut to fit** at a word, and the run history says so. A main text that is too long **stops the step** with a message: half a headline is worse than none. Ask the AI step for a length, such as *"at most 12 words"*.
- **Languages:** everything written in Latin letters (Vietnamese and Turkish included), Greek, Cyrillic, Chinese, Japanese, Korean, Georgian, Armenian and Ethiopic. **Not yet:** Hindi and the other Indian scripts, Arabic, Hebrew, Thai, Lao, Khmer, Burmese and other scripts whose letters join, change places or carry marks on top of each other. The drawing can't do that, so the step refuses them instead of drawing them wrong.
- When a look's font does not have a letter of a text, the **whole text** is drawn in Inter, so a word is never in two fonts. This is what happens to Greek and Cyrillic in most looks.
- **Accents without a letter of their own**, such as the stress marks in "за́мок" or the tone marks of Yoruba, are left out, and the run history says so. Ordinary accented letters (é, ş, ế) are fine.
- **Emoji** are drawn in colour. The few that are newer than 2021 are left out, and so is a sign that no font has. A *letter, number or currency sign* that no font has stops the step, because the card would say something else without it.

## If it fails

| The message says | Do this |
| --- | --- |
| "The headline is empty" (or quote, number, title, list) | The variable in it was empty. Look at the step before it in the run history. |
| "The headline is N characters long. A card has room for …" | Ask for a shorter text, or use a layout with more room. |
| "… is in Thai, which cards can't draw correctly yet" / "has a character that can't be drawn" | See [Words](#words). |
| "The letters of this text can't be fetched from Google Fonts right now" | Only for texts in letters other than Latin and Cyrillic. Run the workflow again in a few minutes. |
| "That is too much text for one card" | The address would get too long. Use fewer words. |
| "The picture can't be used. This link opens a web page, not a file" | Open the picture on its own and copy that address. |
| "The picture can't be used. … (404)" or "without signing in" | The photo is gone, or not public. |
| "This link to a picture on your Assets page has stopped working" | The link is older than 8 days. Take a new one from an Assets step in the same workflow. |
| "NEXT_PUBLIC_APP_URL is not set on the server" | Set it to the address the app runs at. |
| "This server can't make pictures: its image library (sharp) did not load" | Run `npm ci` on the server itself. The reason is in the server's log. |
| "Instagram downloads the image from its link, so the link must work from the internet" (in the Instagram step) | The app runs on your computer. Post from the deployed app. |

A photo's site that is busy or slow, and letters that can't be fetched, are tried once more by the run itself. Everything else above stops the step at once.

---

## What it uses, and what leaves your server

Everything here is free and needs no key.

- **Fonts** come from [Google Fonts](https://fonts.google.com) (Open Font License: free for any use). Each font is downloaded whole and kept, so Google never sees a card's words. For letters a font lacks, such as Japanese, only **which** letters are needed is sent: each once, in alphabetical order.
- **Emoji** are [Twemoji](https://github.com/twitter/twemoji) pictures (CC BY 4.0), from the jsDelivr network. The licence asks for a credit, which the dialog and the README give.
- **Photos** are read from the address you gave, through the same guard as the app's other downloads: it never opens an address inside the server's own network.
- When Google Fonts can't be reached, a card in Latin or Cyrillic letters is drawn in the plain font that comes with Next.js, and drawn again properly the next time it is asked for. Other letters can't be drawn without it, so the step fails and says so.

The first card in a look takes about two seconds, because its fonts are downloaded. After that a card takes a fraction of a second, plus the time to download its photo.

## Sharing

A public copy of a workflow (Explore, or a fork) keeps the layout, look and words of an Image card, and **clears the link of its photo**, unless that is only a variable such as `{{image.url}}`.

---

## Tests

```powershell
npm run test:cards
```

They draw real pictures, with stand-ins for Google Fonts and the emoji, so they need no internet. They check that text never runs out of its room, that every look can be read, that no card has empty boxes for letters, that an address can't be changed, and what the step refuses.

## Code map

| File | What it does |
| --- | --- |
| `features/cards/lib/card.ts` | The layouts, shapes, limits and words: cleaning, cutting, what is refused |
| `features/cards/lib/themes.ts`, `colors.ts` | The looks, and whether two colours can be told apart |
| `features/cards/server/draw.tsx` | Draws a card: the five layouts and the backgrounds |
| `features/cards/server/fit.ts` | Measures letters and finds the largest size and the best line breaks |
| `features/cards/server/fonts.ts`, `emoji.ts` | Which fonts a text needs, fetching them, and leaving out emoji that can't be drawn |
| `features/cards/server/photo.ts` | Reading a photo safely, cutting it to shape, and the sample photo |
| `features/cards/server/link.ts` | The signed address: packing a card into it and reading it back |
| `features/cards/server/picture.ts` | The last few finished pictures |
| `features/cards/components/card-preview.tsx` | The live preview |
| `app/api/cards/[code]/[signature]/[name]/` | The public picture |
| `app/api/cards/preview/` | The preview, for signed-in people |
| `features/executions/components/image-card/` | Settings (`config.ts`), the run (`executor.ts`), the editor (`dialog.tsx`, `node.tsx`) |
| `prisma/migrations/20261223200000_image_card_node/` | Adds `IMAGE_CARD` to `NodeType` |

**To allow another script**, add it to `NOT_DRAWN` in `card.ts` and its font to `OTHERS` in `fonts.ts`, then **look at** a few real sentences in it: marks that sit in the wrong place don't fail any test.

**To add a look**, add an entry to `THEMES`; the tests check that it can be read. **Never rename or remove one**, or a layout or shape: addresses made with it are out there. When what an address holds has to change, raise `VERSION` in `link.ts` and keep reading the old one.
