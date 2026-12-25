# Life Quests

**Campaigns → Life Quests** is where people tell [Pika](./PIKA.md) what is going on in their life, and turn it into quests: a driver's licence, college work, applying for jobs, a topic to learn, or anything else. Every quest has small steps with days, or comes round on the weekdays you choose. Doing them earns points, levels and badges. Clock Work reminds you on the devices you pick, and puts the days in your Google Calendar.

What someone writes here is private, so it is kept in a **database that belongs to them**, not to Clock Work. They make one for free and paste its connection URL under **Credentials**. The AI that talks with them is their own too, and is optional. Nothing is added to `.env`.

## Set up once

```
npx prisma migrate deploy
```

Then restart the app, and let Inngest [sync it again](https://www.inngest.com/docs/apps/cloud) so that it knows the new background function (the dev server does that by itself). Migration `20261225090000_life_quests` adds a kind of notification, and a column that says which sign-in a push message goes to. It changes no data that is there.

Until it has run, everything on the page works except reminders, and its settings say so. Push messages also need the [three VAPID settings](./NOTIFICATIONS.md#setting-up-push-once), as every push message does.

---

## For people who use it

### First, a database

The page asks for it the first time, and shows how to get one. Pika explains it as well: "How do I start with quests?"

| | [Neon](https://neon.com/faqs/free-plan-limits-and-quotas) (the easiest) | [Supabase](https://supabase.com/pricing) |
| --- | --- | --- |
| What to copy | **Connect** on the project's page, then the connection string | **Connect**, then **Session pooler**, with your database password filled in |

Save it under **Credentials** as a **Postgres database**. Any other Postgres works too, if it can be reached over the internet, is encrypted, and lets the user in the URL make tables. For quests it doesn't need pgvector; [files](./FILE_CHATS.md) do. One database can hold both.

- With **one** database saved, quests go in there. With several, the page asks which.
- **Settings → Your database → Use another one** moves everything to a different one, or uses that one as it is. **Connect a new one** asks the same once its URL is saved.
- If the credential is deleted, the quests stay in the database. Save the same URL again and everything is back.

### Making quests

| Way | How |
| --- | --- |
| **Say it in one line** | "Dentist on Friday at 10", "Gym every Monday and Thursday at 18:30", "Renew passport by 12 March". The day, the time and the repeat are read from it |
| **Tell Pika** | Write or say what is going on. Pika answers, and suggests quests with steps and days that fit what is already planned. You check them, change what you like, and add the ones you want |
| **Start with a ready-made one** | Driver's licence, applying for jobs, getting through a semester, an exam, moving house, and more. The days are counted from today |
| **Write it yourself** | **New quest**: steps in order, or a routine on certain weekdays |

Only the second one needs an AI (Gemini and Groq have a free tier). **Nothing Pika suggests is added until you press the button.**

Each quest belongs to a part of life (work, learning, paperwork, health, home, money, people, fun), and can be easy, medium or hard. A quest about jobs opens your [job list](../README.md), one about a topic starts a [learning plan](./LEARNING_CAMPAIGN.md) for it.

### The page

| Tab | Shows |
| --- | --- |
| **Today** | What the day has for you, what is late, what comes next, and your week |
| **Quests** | All of them, by part of life. Open one to tick steps, change it, pause it or delete it |
| **Timeline** | Every quest across the weeks, with its steps on their days |
| **Talk with Pika** | What you told Pika and what it suggested. It goes on where it stopped, on any device |
| **Settings** | Reminders, devices, Google Calendar and the database |

A step that is late can be given another day with one press. Something ticked by mistake is unticked the same way, and its points go back.

### Points, levels and badges

| Done | Points |
| --- | --- |
| A step, or a round of a routine | 10 easy, 20 medium, 40 hard |
| A whole quest | A bonus on top, more for a long one |

Level 2 takes 100 points, level 3 takes 250, level 4 takes 450, and each one a little more than the last. **Days in a row** counts days with at least one thing done; today only counts against it once it is over. There are 11 badges, such as "Full week" for 7 days in a row.

There is nothing to buy or lose, and nobody else sees it.

### Reminders, on the devices you choose

| When | What | At first |
| --- | --- | --- |
| In the morning | What the day has for you, and what is still open from the last three days | 08:00 |
| In the evening | What is still open that day | 20:00 |
| At its time | A step or a routine that has a time | On |

Nothing is sent when there is nothing to say. Each quest has its own switch as well.

**When you are signed in on several devices, the page asks which of them reminders should go to**, and asks again when a new one signs in. Under **Settings → Devices** you see all of them, choose some or **every device**, and turn push on for the one you are using. A browser has to allow messages once itself, so the others are turned on from there. **Send a test** shows that it works.

- Signing a device out also stops its messages: on the device itself, from another one in [your profile](./NOTIFICATIONS.md#push-on-this-device), or with a new password.
- Reminders also appear under **Notifications**, where they can be switched off altogether.
- Times follow the clock of the device you used last.

### Google Calendar

Open a quest and press **Add to calendar**, or press **Add to Google Calendar** under **Timeline** for all of them. **Settings → Google Calendar** can add every new quest by itself, and says which calendar they go in. Google asks once for permission.

- Each step with a day becomes an event, a routine becomes a repeating one, and the last day of a quest gets one too.
- Changing, ticking, pausing or deleting a quest changes the calendar with it.
- An event you delete in Google Calendar isn't made again, unless you add the quest once more.
- Changes made in Google Calendar don't come back into the quest.

For another calendar, **Timeline → Calendar file** gives you an `.ics` file. It is a copy, so it doesn't change with the quests.

### With Pika, from any page

"What's on my list today?", "Remind me to call the bank tomorrow at 10", "I need to renew my passport by March", "I finished the eye test", "Help me plan my semester", "Show my timeline". Pika asks before it adds something or ticks it off.

### If something goes wrong

| It says | What to do |
| --- | --- |
| The database with your quests is not connected any more | Save its connection URL under Credentials again |
| Your quest reminders are paused | The database couldn't be opened several times in a row. Open the page to see why. Reminders go on as soon as it works |
| No device gets your reminders yet | Turn push on where you want them, under **Settings → Devices** |
| Your Google Calendar missed a change | Google refused it or couldn't be reached. Press **Try again**. Where Google has to be connected once more, it asks for that |
| The AI you use has run out for now | Wait, or connect another. Quests can be made without one |

---

## Privacy

| What | Where it is |
| --- | --- |
| Quests, steps, what was done and when, what Pika should remember, the talk | In the person's own database, in the schema `clock_work` |
| Which database that is, reminder times, time zone, chosen devices and calendar | In Clock Work's MongoDB, in `life_quests` |
| The connection URL | In Clock Work's database, encrypted. It never goes back to the browser, and never to an AI |
| Titles of what is due | In a reminder: the list of notifications, and a push message |
| Titles, days and the reason of a quest | In Google Calendar, for the quests that were added |

- **The AI that answers** is the person's own. It gets what they say, the end of the talk, their open quests, and the few things Pika was asked to remember. **Settings → What Pika should know about you** shows those, and lets them be changed or cleared.
- **When someone writes that they may hurt themselves**, no AI is asked. They get a plain answer with free helplines in their country, and no quests.
- **Start over**, under **Talk with Pika**, deletes what was said from the database. The quests stay.

---

## How reminders work

A reminder is one delayed event for each person (`campaign/quests.due`), not a clock that looks at everyone. When it arrives, `inngest/life-quests.ts` opens that person's database, sends what is due, and asks for the next event at the next moment something is due, at most six days ahead. So a free database can sleep in between, and nothing runs for people without quests.

- `slot` in `life_quests` is the time of the one event that counts. A change that is due earlier asks for a new one, and the old one ends by itself when it arrives.
- A reminder has a key for its day and kind, so it is sent once, however often the event is tried.
- One that is more than three hours late isn't sent.
- When the database can't be opened, it is tried again after 10 minutes, 1, 6 and 24 hours. After the third time the person is told. Then it is left alone until the page is opened.

---

## For developers

| Where | What |
| --- | --- |
| `features/quests/lib/` | Plain functions, tested on their own: a quest and its days (`quest.ts`), points and badges (`game.ts`), reading one line (`quick-add.ts`), when to remind (`reminders.ts`), devices, the calendar, the timeline, the talk with the AI (`talk.ts`) |
| `features/quests/server/library.ts` | The tables in the person's database |
| `features/quests/server/home.ts` | Which database that is, and opening it |
| `features/quests/server/{service,talk,reminders,calendar,devices}.ts` | What can be done with quests |
| `features/quests/client/board.ts` | The board in the browser: a tick shows at once, and is taken back if it can't be saved |
| `app/api/campaign/quests/` | One route for quests and one for the talk. They wait for the person's own database, so they are not in tRPC |
| `features/databases/server/connected.ts` | The databases someone connected. Files use it too |
| `features/notifications/server/devices.ts` | Which sign-in a push address belongs to |
| `features/pika/lib/topics/quests.ts` | What the assistant understands about quests |

Tables in the person's database: `quests` (one row of JSON for each), `quest_deeds` (everything done, with its points), `quest_people` (what Pika remembers) and `quest_talk`. They are made the first time they are needed. `owner` is the account, so two people can share one database without seeing each other's quests.

Points are never counted up: level, streak and badges are worked out from `quest_deeds`. Someone could write points into their own database, which would only fool themselves.

**To add a ready-made quest:** add it to `READY_MADE` in `lib/ready-made.ts`. It should hold in any country, so name no office or exam.

Limits are in `features/quests/options.ts`: 300 quests, 40 steps in one, 12 added at once.

Tests: `npm run test:quests`.
