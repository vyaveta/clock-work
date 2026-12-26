# App metadata, icons and share cards

What a browser, a phone or a chat app shows for Clock Work: the **title and icon on a browser tab** (the icon beside the title, and the one on a Windows taskbar or a pinned site), the **home screen icon**, the **card** a link turns into when it is pasted in a chat, and the **installable app**. Everything comes from files in `app/` and one settings file, so changing the name or the logo is a small, local edit.

## What is where

| File | What it is for |
| --- | --- |
| `config/site.ts` | The app's name (`Clock Work`), tagline, description and `siteUrl()`. The page metadata, the manifest and the share cards read these, so a rename is one edit. |
| `app/layout.tsx` | The default title (**Clock Work · Visual workflow automation**) and the title template (`%s · Clock Work`), description, keywords, the link-card text (Open Graph and Twitter), the colour of the browser's bar on phones (light and dark), and the settings for the installed iPhone app. |
| `app/icon.svg` | The logo, as a vector. Modern browsers use it for the tab icon, so it stays sharp on high-resolution Windows screens and in dark mode. |
| `app/favicon.ico` | The same logo at 16, 32 and 48 px, for browsers and tools that ask for `/favicon.ico` (older browsers, the Windows taskbar's pinned sites, bookmark bars). |
| `app/apple-icon.png` | 180 × 180 px, the icon when someone adds the site to an iPhone or iPad home screen. |
| `app/manifest.ts` | Makes Clock Work **installable** (served as `/manifest.webmanifest`): its own window, an icon on the desktop or home screen, a start page (`/`, which opens [what someone came for](./WELCOME_AND_SIDEBAR.md)) and colours for the splash screen. |
| `public/icons/icon-192.png`, `icon-512.png`, `icon-maskable-512.png` | The installed app's icons. The **maskable** one fills the whole square so a phone can cut it to any shape. |
| `app/opengraph-image.png`, `app/twitter-image.png` (and their `.alt.txt`) | The **1200 × 630 px** card shown when a link is pasted in Slack, Discord, WhatsApp, X and similar. The `.alt.txt` file is the card's description for screen readers. |

Next.js finds these files by their names and adds the matching `<link>` and `<meta>` tags to every page, so nothing is imported by hand.

## Page titles

Every page gets its own name in front of the app's name: **Billing · Clock Work**, **Credentials · Clock Work**. A page sets it with a line at the top:

```ts
export const metadata: Metadata = { title: "Billing" }
```

A page whose name depends on what is open uses `generateMetadata` instead: a workflow's own name in the editor, `<name> · Explore` on a public workflow, a person's name on a profile (only when their profile is visible). Pages that set nothing show the default title.

## The address in share cards

A link card needs the **full address** of the card image, so it needs to know where the app is served. It reads `NEXT_PUBLIC_APP_URL`, the same setting the approval and asset links already use. Without it, or when it is not a web address, it falls back to `http://localhost:3000`: fine on a development machine, but a deployment must set it, or a pasted link shows a card whose image points at localhost. Nothing else breaks without it.

## Changing the logo or the name

- **Name, tagline, description:** edit `config/site.ts`. The card images are pictures, so redraw them if their wording changes (the alt text in the `.alt.txt` files too).
- **Logo:** edit `app/icon.svg`, then export it again as the PNGs and the ICO above, at the sizes in the table. A few rules from how they were made: the tab icon and the home screen icons are the logo on its own background colour; the maskable icon is a full square with the logo in the middle half of it, so a phone can cut it to any shape without cropping the logo; the favicon holds three sizes (16, 32 and 48 px) as PNGs. Reload with a hard refresh after changing it: browsers cache tab icons for a long time.
- **Colours of the installed app and the browser bar:** `background_color` and `theme_color` in `app/manifest.ts`, and `themeColor` in `app/layout.tsx`.

## Checking it

With the app running, open these in a browser: `/favicon.ico`, `/icon.svg`, `/apple-icon.png`, `/manifest.webmanifest`, `/opengraph-image.png` and `/twitter-image.png` (the card images are plain files, so their addresses end in `.png`; the page's tags add a `?…` version after them, so a changed card is fetched again). In the page source, the `<head>` should hold the title, description, `og:` and `twitter:` tags and the icon links. Chrome's **Application** tab in the developer tools shows the manifest and whether the app can be installed. Chat apps cache link cards: a link that was shared before a change may keep its old card for a while.

## Not included

- No `robots.txt` or sitemap: the pages are behind a sign-in, and the app has no public landing page to index.
- The installed app does not work offline. The manifest only describes the app; there is no offline page.
