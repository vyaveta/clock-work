# Learning campaign

**Campaigns → Learning** turns any subject into a plan: modules and topics in the order to learn them, a lesson, quiz and tutor for each topic, YouTube videos that carry on where you stopped (in a [mini player](#mini-player) if you like), [music to study to](#focus-music), targets with dates, and an optional Notion database that stays in step with it.

No environment variable is needed, and plans are kept in MongoDB, beside the job campaign's data. The one thing to set up is for [searching YouTube](#searching-youtube) inside the app: a database migration and a key of your own.

Beside the plans are three more tabs, each with a guide of its own:

- **Languages**, for learning one word by word: [LANGUAGES.md](LANGUAGES.md).
- **Files**, for talking to Pika about a PDF or a Word file: [FILE_CHATS.md](FILE_CHATS.md).
- **Codebases**, for seeing how some code fits together, and having it explained: [CODEBASES.md](CODEBASES.md).

---

## Make a plan

Press **New plan** and type what you want to learn. The rest has defaults:

| Field                       | What it does                                                   |
| --------------------------- | -------------------------------------------------------------- |
| Level                       | Beginner, Intermediate or Advanced                             |
| Depth                       | About 15, 30 or 50 topics                                      |
| Hours a week                | Sets the daily goal and the module dates                       |
| Finish by                   | Optional. Module dates are spread up to it                     |
| Goal, what you already know | Optional. The AI shapes the plan around them                   |
| AI                          | The service, key and model that write everything for this plan |

The AI returns modules, and for each topic a time estimate, a difficulty and the topics it builds on. A plan holds up to 14 modules and 120 topics, and one person up to 30 plans.

## What a plan has

- **Roadmap:** the whole plan as a map, modules down the middle and topics on both sides. A lock means a topic builds on something not finished yet; it can still be opened.
- **Syllabus:** every topic as a list, with search and filters. Tick topics off here, or add your own.
- **Today:** the daily goal, the week's hours, the streak, reviews due and what comes next.
- **Progress:** time by week and by day, when you will finish, milestones and achievements.
- **Settings:** Notion, targets, a calendar file, the AI, rename and delete.

Opening a topic shows:

| Tab           | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Learn         | A lesson written when first asked for and then kept: key points, an example, practice, pitfalls and searches to run                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Videos        | YouTube videos saved to the topic, played here (see [Videos](#videos))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Quiz          | Five questions. 80% or more passes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Q&A with Pika | A one-on-one call for after a topic. Pika asks five questions aloud and you answer aloud. With Gemini Live turned on in Pika's settings it is one live conversation in the live voice you picked, which you can interrupt. Without it, Pika speaks and listens in turns with the services under Speaking and Listening. It never swaps the live voice for another without asking. The keyboard button is for equations and symbols. Leaving the tab, closing the topic or talking to Pika elsewhere puts the call on hold with the microphone off, reloading the page ends it. Afterwards the plan's AI marks it out of 10, with your mistakes, what to improve and a better answer for each question. The result is kept with the topic's notes (the last 30 calls), in the app only, not in Notion. 8 or more on a topic that is due counts as a good review |
| Explain it    | Explain the topic in your own words; the AI says what is missing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Ask a tutor   | A short chat about this topic. It is not saved                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Notes         | Your own notes, saved as you type                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

Below them are **Focus** (a timer that keeps running until you log it), **Add time**, **Too hard? Split it** (adds smaller topics to learn first) and remove.

**Reviews.** A finished topic comes back after 1 day, then 3, 7, 16, 35 and 90 days while you still remember it. Forgetting starts again at 1 day. A quiz taken on a topic that is due counts as its review.

**Calendar.** **Download .ics** gives a file with a daily study block and a reminder, plus a day for each module that is not finished. Import it into Google Calendar, Outlook or Apple Calendar. It does not update itself: download it again after changing targets.

---

## Videos

Open a topic's **Videos** tab to add up to 20 videos to it. There are two ways:

- **Paste a link** of any YouTube video (watch, youtu.be, Shorts or live). Nothing to set up.
- **Search**, with your own key (below). A lesson's video suggestions open here. Without a key the same button searches on youtube.com, to copy a link from.

Videos play inside the app with YouTube's own player. A video whose owner does not allow that is refused when you add it.

- **Carrying on.** Opening a video starts where you left it, on any device. **Continue watching** on the Today tab lists the unfinished ones.
- **What counts as watched** is what was actually played: jumping ahead counts nothing. With 90% played a video is marked watched; you can also mark it yourself, or **Start over** to clear it.
- **Study time.** Each full minute of watching is added to the topic and to the day, and marks the topic as being learned. While the focus timer runs, only the timer counts.
- **Practice.** Slow a video down to 0.5× or 0.75×, or **Repeat a part**: press **Start here** and **End here** as it plays. The repeated part lasts until you close the video.

Progress is sent every ten seconds, on pause, and when the player is closed. Removing a video, or its topic, forgets what was watched of it; study time already logged stays.

### Mini player

A video can carry on in a small box in the corner while you use the rest of the app, the workflow editor included.

- **Mini player** under the video sends it there and closes the topic. Leaving the page, the topic or its Videos tab while a video is playing does the same; a paused video is simply closed.
- Drag the box by its title bar, or focus the bar and use the arrow keys. It stays where you leave it.
- **↗** opens its lesson and puts the video back in the page. **×** closes it.
- Progress is saved as usual. Another lesson's videos leave the box alone until you press **Watch this one**.

The box is 200 pixels high and on screen whenever the video plays, as YouTube's rules require. It does not survive reloading the page or signing out. In browsers that cannot move a playing frame (Safari, and older Chrome, Edge and Firefox) the video loads again at the same place each time it moves between the page and the box.

### Searching YouTube

1. Once per installation, add the YouTube credential type to the database: `npx prisma migrate deploy`.
2. In Google Cloud, turn on **YouTube Data API v3** for a project and create an **API key** (it starts with `AIza`).
3. Save it under **Credentials → YouTube**. The key is checked with YouTube as you save it.

It is free and needs no billing account. The daily quota allows about 100 searches, and each person uses their own key. A Gemini key from Google AI Studio does not work for this. The key is used only by the server, and the newest one saved is used.

---

## Focus music

**Focus music**, at the top right of every page of the app, is free and needs no key. Drag the button wherever you like, or focus it and use the arrow keys. It stays where you leave it.

- **Stations:** Lo-fi beats, Calm, Classical and Rain. **Search** finds other free audio (piano, jazz, ocean…).
- In the workflow editor the button is on the canvas, beside the one that adds a step. On a phone it is at the right edge.
- Once a track is chosen, a small player goes with you to every page until you close it. It can be dragged as well. Until you do, it sits in the bottom corner on a small screen. In an open topic, **Music** in the bottom bar plays and pauses it.
- One sound at a time: the music pauses while a video plays and comes back afterwards, unless you paused it yourself.
- It never starts by itself. The station, shuffle and volume are remembered in the browser.

**Where it comes from.** [Wikimedia Commons](https://commons.wikimedia.org), whose files may be played from another site if each licence is followed. The licences used are Creative Commons (some require credit, which the player shows with a link to the file) and public domain. The stations are a fixed list in `features/music/lib/stations.ts`; if a file is removed from Commons, the player moves on to the next track. Search results are whatever people have uploaded, so their quality varies.

Free To Use (freetouse.com) was not used: its free licence covers videos and other content on social platforms, and a web app needs their paid plan.

The browser fetches music and searches straight from Wikimedia, so Wikimedia sees the visitor's IP address and search words. Say so in the privacy page if it lists third parties.

---

## AI and cost

| Service            | Key                 | Cost                                                      |
| ------------------ | ------------------- | --------------------------------------------------------- |
| Gemini             | The app's, or yours | The app's key offers only the free-tier models            |
| Groq               | The app's, or yours | Free tier. A large plan may be too long for a small model |
| OpenRouter         | Yours               | Free models only                                          |
| NVIDIA, Cloudflare | Yours               | Free allowance                                            |
| OpenAI, Anthropic  | Yours               | **Paid**: each request is billed to your account          |

Gemini starts on 3.1 Flash-Lite. A request is given 60 seconds, which a larger or busy model may not make; if one does not answer, choose another under **Settings** (or on the new-plan form).

Saved keys come from **Credentials**, as they do for workflow steps. Lessons and quizzes are saved, so reading them again costs no further request. AI can be wrong: check anything that matters.

---

## Notion

### Set up once

1. Make a Notion integration and save its token as a **Notion** credential (the steps are in [NOTION_NODE.md](NOTION_NODE.md)). It needs **Read content**, **Insert content** and **Update content**.
2. In Notion, open the page the plan should go in, press **•••**, then **Connections**, and add the integration.
3. In the plan's **Settings**, choose the credential, paste the page's link and press **Connect and sync**.

A database is made inside that page with one row per topic: **Topic**, **Status**, **Module**, **Order**, **Minutes**, **Studied**, **Difficulty**, **Next review**, **Target date**, **Notes** and **Topic ID**. A topic's lesson is written into its row's page.

### What goes which way

- Status, notes, time studied and review dates are sent as you change them in the app (this can be switched off).
- New topics and new target dates go at the next sync, and changes made in Notion come in then: press **Sync now**.
- **Status** and **Notes** go both ways. If both sides changed one since the last sync, the later change wins.
- A row added in Notion with a title becomes a topic, in the module named in its **Module** column, or under "Added in Notion".
- The other columns are written by the app.
- A topic's title and module are not overwritten in Notion, and renaming a row there does not rename the topic.
- A row deleted in Notion is made again at the next sync. To drop a topic, remove it in the app.
- A renamed or deleted column is left alone, and the app's data is never emptied because of it. For **Status**, **Notes** and **Topic ID** the sync also says so.
- A large plan syncs in batches of 20 rows.

Disconnecting leaves the database in Notion. Connecting again makes a new one.

---

## Where it lives

- `features/learning/`: the types, the planning rules (`lib/`), the server (`server/`) and the screens (`components/`).
- `app/(dashboard)/(rest)/campaigns/learning/`: the pages.
- `features/languages/`: the Languages tab ([LANGUAGES.md](LANGUAGES.md)).
- `features/documents/`: the Files tab ([FILE_CHATS.md](FILE_CHATS.md)).
- `app/api/campaign/learning/`: the requests that call an AI or Notion, and `watch`, which saves video progress. Everything else is the `learning` tRPC router.
- `features/youtube/`: reading YouTube links, and asking YouTube about videos.
- `features/media/`: what carries on across pages (the corner video and the music, placed in the dashboard layout) and dragging.
- `features/music/`: the stations, searching Commons and the music player.
- MongoDB collections: `learning_plans`, `learning_content` (lessons and quizzes), `learning_videos` (saved videos and what was watched), `learning_activity` (minutes per day, of languages too) and `learning_files` (which files somebody has added, without their text).

Tests: `npm run test:learning` and `npm run test:media`.
