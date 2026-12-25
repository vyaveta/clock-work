# Notifications, following and What's new

People can **follow** each other from their profiles. Clock Work tells you when someone **follows you** or **stars your workflow**, when a company **answers one of your job emails**, when a **run of your workflow fails** (or finishes, if you ask for that), when one of your [life quests](./LIFE_QUESTS.md) is due, and when you **reach your run limit**. An admin can post **What's new** for everyone when a feature is added. Each of these is a *notification*: it appears in a list on the **Notifications** page, and, if you turn it on, also as a **push message** on your phone or computer, even when Clock Work isn't open.

**Everything here is free**: push messages are carried by the browsers' own push services, so there is no account to pay for. **Nothing ever pops up inside the app**: no toast, no dialog, no banner when you open Clock Work, not even for What's new. A number appears on a bell and in the sidebar, and you look when you want to.

---

## For people

### Where they are

- The **bell** in the top bar and **Notifications** in the sidebar both open the **Notifications** page. Each shows how many are unread, as a number, and nothing else.
- The page lists everything newest first, 20 at a time (**Show more** adds 20 more). **All** and **Unread** switch the list. A dot and a bold title mark what you haven't read.
- Opening a notification takes you to what it is about and marks it read. The ✓ marks it read without opening it and the ✕ removes it (on a computer they appear when you point at a notification; on a touch screen they are always there), and **Mark all as read** does what it says. **Choose what you get** opens the settings for them.
- The numbers are looked up again every minute while Clock Work is open, and when you come back to the tab.
- A notification is kept for 90 days. Old ones go the next time you get a new one.

### What you can be told about

| Kind | When | At first |
| --- | --- | --- |
| **New followers** | Someone follows you. Once for each person: following again after unfollowing doesn't tell you a second time (unless you removed the first notification from your list). | In the app and push |
| **Stars on your workflows** | Someone stars one of your public workflows. Once for each person and workflow, in the same way. | In the app and push |
| **Failed runs** | A run of one of your workflows fails. | In the app and push |
| **Finished runs** | A run of one of your workflows finishes without a problem. | **Off.** A workflow on a schedule would fill your list, so you opt in. |
| **Run limit reached** | Your schedules and triggers are paused because you used up your daily or monthly runs. Once for each day or month. | In the app and push |
| **Job search computer off** | A scheduled or triggered job search can't reach the computer that searches some job boards: when it starts waiting, and if it goes on without it. While unread, later ones about the same workflow join it. Admins are told too, at most once a day. See [the job scraper](JOB_SCRAPER.md#when-it-is-not-running). | In the app and push |
| **Answers to job emails** | A company answers one of your job emails, or an email comes back because it couldn't be delivered. It shows the first words of the answer. Only while the [reply tracker](JOB_REPLIES.md) is on, and only for answers of the last two days. | In the app and push |
| **Follow-ups to review** | A follow-up to a job email nobody answered is written and waits for you. While unread, later ones join it. | In the app only |
| **Quest reminders** | What your [life quests](./LIFE_QUESTS.md#reminders-on-the-devices-you-choose) have for the day, at the times you chose there. An unread one from the day before goes when the next one comes. | In the app and push, on the devices you chose |
| **What's new** | News from the Clock Work team about new features. | In the app and push |

Runs mean runs of your workflows. Job-search campaign emails are not runs of a workflow, and a run you cancelled is not news.

**A workflow that keeps failing is one notification, not hundreds.** While a failure notification about a workflow is unread, the next failure of the same workflow is added to it ("“Nightly report” failed 5 times"), with the newest error. When you read it, the next failure starts a new one. It also sends **at most one push every 15 minutes**: its count and its place at the top of the list still update each time.

### Choosing what you get

**Settings → Notifications** (or **Choose what you get** on the Notifications page) has a switch for each kind and each place:

- **In the app**: whether it is put in your list at all. A kind you switch off here is never recorded.
- **Push**: whether it is also sent to your devices. **Push only works together with In the app**: a push is the same notification sent to your devices as well, so the Push switch is off and locked while In the app is off.

These choices belong to your **account**, so they follow you to every browser.

### Push on this device

Push is turned on **for one browser or device at a time**, from **Settings → Notifications → Push on this device**:

1. Press **Turn on**. Your browser asks whether Clock Work may show notifications. Say yes.
2. Press **Send a test** to check it. A message arrives within a moment.
3. **Turn off** forgets this device again. Signing out also forgets it, so a shared computer doesn't keep showing your messages.

What to know:

- **Nothing is asked and nothing is installed until you press Turn on.** Clock Work doesn't register anything in your browser before that.
- An account can have push on up to **10 devices**. Turning it on for an eleventh replaces the one that was turned on first.
- Each device is remembered with the sign-in it belongs to. **Signing it out** from another device, in your profile or by a new password, also stops its messages.
- Every kind of notification goes to all of these devices, except quest reminders: for those you [choose the devices](./LIFE_QUESTS.md#reminders-on-the-devices-you-choose).
- **iPhone and iPad** only allow push for a web app that was **added to the Home Screen** (iOS 16.4 or later): tap Share, then **Add to Home Screen**, open Clock Work from there, and turn push on in Settings. Chrome, Edge, Firefox and Safari on a computer, and Chrome on Android, work in the browser itself. Private windows don't keep push.
- If you press **Don't allow** or block notifications, the page says so; allow them in your browser's settings for this site and come back. The page notices when you return.
- If Settings says **Push isn't set up on this server**, whoever runs Clock Work hasn't added the keys yet (see [Setting up push](#setting-up-push-once)). Notifications still appear in the app.

### Following people

- A profile has a **Follow** button (never on your own), and its **followers** and **following** numbers. Each opens a list of people, 20 at a time.
- You can follow people whose profile is **public**. A private profile can't be followed, and its owner's lists are only visible to them.
- **Private profiles stay private everywhere:** a person with a private profile who follows you or stars your workflow is shown as **Someone**, with no name, picture or link, and the push says "Someone started following you". In a list of followers they are **Private user**. A banned account is shown as **Someone** too and isn't counted.
- Unfollowing always works, even after someone went private. Following them again later doesn't notify them a second time (unless they removed the first notification).

---

## For admins

### What's new

**Admin panel → What's new** writes a message to everyone:

- **Title** (up to 80 characters), **Message** (up to 500) and an optional **Link**: a page in Clock Work such as `/explore`, or a full `https://` address. Scripts, `http://`, other sites written as `//…`, the `/api/…` paths, and anything with spaces are refused, here and again on the server. Each mistake is shown under its field.
- **Also send as a push message** (only offered when push is set up). The preview shows how it will look in someone's list.
- **Send** asks you to confirm and says how many people it reaches (and how many devices it would push to).

Who gets it: everyone with a set-up account who isn't banned and hasn't switched **What's new** off in their settings. It goes to the Notifications page of each person and **nowhere else, so nothing pops up**. The push goes to the devices of the people who left push on for What's new.

The page lists what was sent, newest first (the latest 50), with who sent it, how many people it reached, how many opened it and how many devices the push reached (a message sent in the last few minutes says the push is still being sent). **Delete** takes it out of every list. **A push message that already arrived on someone's device can't be taken back.**

---

## Setting up push (once)

Push needs a pair of **VAPID keys**, which tell push services who is sending. It costs nothing.

1. Make the keys:

   ```bash
   npx web-push generate-vapid-keys
   ```

2. Add three variables to `.env` (and to the host, for example in Vercel's project settings), then restart or redeploy:

   ```
   NEXT_PUBLIC_VAPID_PUBLIC_KEY=<the public key>
   VAPID_PRIVATE_KEY=<the private key>
   VAPID_SUBJECT=mailto:you@example.com
   ```

   - The **private key is a secret.** Never put it in a page or a commit; only the public key is shared with browsers.
   - `VAPID_SUBJECT` is an address push services can reach if something is wrong: a `mailto:` or an `https://` address.
   - Until all three exist and look right, push is simply off: notifications still work in the app, **Settings** says push isn't set up, and What's new offers no push. Nothing breaks.
   - Keep the same keys. If they are replaced, every device must turn push on again (the page does that by itself when it finds a device made for another key).

3. **Apply the database migration** `20261217233000_notifications_and_follows` (it only adds tables and a type, and changes no existing row). `next build` doesn't run migrations, so on the host run `npx prisma migrate deploy` against the production database. Locally, `npx prisma migrate deploy` does it too.

4. Push needs **HTTPS**, except on `localhost`. To try it from a phone against a local server, serve it over HTTPS (for example `next dev --experimental-https`, or a tunnel). A deployment on Vercel is already HTTPS.

5. Check it: **Settings → Notifications → Turn on → Send a test.**

---

## How it works

- **One place makes notifications.** `features/notifications/server/service.ts` has `notifyFollow`, `notifyStar`, `notifyRunFinished`, `notifyLimitReached`, `notifyJobReply`, `notifyFollowUpReady` and `notifyQuests`. Each one first reads the person's own settings, makes the notification and, if they allow push and it is set up, sends it. **None of them ever throws:** a notification that can't be made is logged and dropped, and never costs anybody a follow, a star or a run.
- **Where they are called.** `people.setFollow` and `explore.setStar` (only when the follow or star was really new). `finishExecution` in `features/executions/server/history.ts`, which every way a run can end passes through, for runs whose source is `workflow`. `recordSkippedRun` in the same file, for a run skipped by a limit. For the job campaign, the check for answers (`features/campaigns/server/reply-check.ts`) and the background task that writes follow-ups (`inngest/outreach.ts`). For quests, the background task that reminds of them (`inngest/life-quests.ts`).
- **Once is once.** Each notification has a `dedupeKey` (`follow:<person>`, `star:<person>:<workflow>`, `run:<run>`, `limit:<day|month>:<reset time>`, `announcement:<id>`, `job-reply:<message>`, `job-follow-up:<draft>`, `quest:morning:<day>`) that is unique for each person, so a double click or a retried step can't make two.
- **Runs join.** An unread run notification has a `mergeKey` (`RUN_FAILED:<workflow>`), unique for each person. The next failure of that workflow adds to it instead of making another: the count goes up, the time and the error are replaced. Because the **database** enforces it, failures that arrive at the same moment still make one notification and one push. Reading a notification clears its key, so the next failure starts a new one. Follow-ups join in the same way, all of them in one (`JOB_FOLLOW_UP`). The count is a tally, not an audit: the same event arriving again right after is ignored, but a retry that arrives after other runs joined may count twice.
- **Push is claimed.** Before sending, the row is claimed with one update (`pushedAt` must be empty or older than 15 minutes), so a push goes out once however many events arrive together.
- **Push goes after the response.** A click on Star or Follow never waits for someone's phone: delivery runs through `after()` once the response is sent (`server/after.ts`), and inline where there is no request (scripts, tests).
- **Names respect profiles.** A person's name is used only while their profile is public (`visibleActor`, and `author()` when listing). A notification stores who did it, not their name, so a later change of name or of privacy applies at once.
- **Dead devices clean themselves.** A device whose push service answers 404 or 410 is deleted; any other failure is only logged (without the device's address, which is a secret of that device's).

### What keeps push safe

- **Only real push services are called.** The server sends each push to the address the browser gave it, so an address anyone could set would make the server call any `https` address. Only the services of today's browsers are accepted: `fcm.googleapis.com` (Chrome, Edge, Opera, Brave, Android), `*.push.services.mozilla.com` (Firefox), `*.push.apple.com` (Safari) and `*.notify.windows.com`, over HTTPS on port 443, with no user name or password and at most 1,000 characters. The check runs when a device is saved and again when it is sent to. A browser with another push service is told it isn't supported.
- **Keys are checked** by length and characters, and the VAPID keys by what they decode to.
- **Devices belong to one account.** An address saved from another account moves to it. An account can't remove someone else's device, and `Send a test` goes only to its own devices, at most once every 5 seconds.
- **Everything a person can read is theirs.** Every query is limited to the signed-in account's rows; an id that belongs to someone else matches nothing.
- **Links are held to one rule** in the admin's form, on the server and where they are shown: a page in the app or an `https` address, nothing else.
- **The service worker** (`public/sw.js`) does two things: show a message when one arrives, and open the right page when it is clicked. It caches nothing and answers no page requests, so it can never serve an old page. It is served with `Cache-Control: no-cache` and a policy that allows only its own code, is registered only when someone turns push on, and is removed when they turn it off. A message pointing anywhere but this site or an `https` address opens the Notifications page instead.
- **Messages are short.** A push carries a title (120 characters), a body (240), a page to open and a tag. It never contains anything else about the account.

### Not done

- **No email, SMS or desktop-app notifications**, no digest, and no setting for one workflow only.
- **Followers aren't told when you share a new workflow**, and there is no feed of the people you follow. Following only makes the notifications above possible.
- **What's new is sent in one go.** The list entries are made in batches of 500 and the push goes out after the response, 200 devices loaded and 8 sent at a time. That is comfortable for hundreds of devices and thousands of people; for a very large audience, move the push to a background job (Inngest) that sends in slices.
- **The app badge** (the number on an installed app's icon) isn't set.
- **Delivery depends on the browser's push service.** A push can arrive late, or not at all if the device is off for more than a day (messages live for 24 hours).
- **Real push delivery has not been tried end to end here.** The code is checked with a fake push service; the first real test is **Send a test** on your own device.

---

## Code map

| File | What it holds |
| --- | --- |
| `features/notifications/lib/types.ts` | The ten kinds, their wording, their defaults and groups, and how "push needs the list" is applied. Shared by Settings and the server, so what Settings shows is what the server does |
| `features/notifications/lib/copy.ts` | What each notification says, from what was recorded. The list and the push read the same |
| `features/notifications/lib/link.ts`, `endpoint.ts`, `constants.ts` | The link rule, the push-address rule, and the numbers |
| `features/notifications/server/service.ts` | `notifyFollow`, `notifyStar`, `notifyRunFinished`, `notifyLimitReached`, `notifyJobSearchComputer`, `notifyJobReply`, `notifyFollowUpReady`, `notifyQuests` |
| `features/notifications/server/push.ts` | VAPID settings, `sendPush`, `sendPushToUser` |
| `features/notifications/server/devices.ts` | Which sign-in a push address belongs to |
| `features/notifications/server/after.ts` | Runs work after the response |
| `features/notifications/server/routers.ts` | `notifications`: `list`, `unreadCount`, `markRead`, `markAllRead`, `dismiss`, `settings`, `setSetting`, `pushStatus`, `subscribe`, `unsubscribe`, `sendTest` |
| `features/notifications/server/admin-routers.ts`, `announcements.ts` | `announcements`: `list`, `audience`, `send`, `remove`, and the fan-out |
| `features/people/server/routers.ts` | `people.get` (with follower counts), `setFollow`, `follows` |
| `features/notifications/components/`, `hooks/` | The page, the bell, the item, the settings section and the push button |
| `features/notifications/lib/push-client.ts` | Asking for permission, subscribing, and forgetting a device, in the browser |
| `features/people/components/follow-controls.tsx`, `hooks/use-follow.ts` | The Follow button and the follower lists |
| `features/admin/components/announcements-panel.tsx`, `hooks/use-announcements.ts`, `app/(dashboard)/(rest)/admin/announcements/page.tsx` | The What's new tab |
| `app/(dashboard)/(rest)/notifications/page.tsx` | The Notifications page |
| `public/sw.js`, `next.config.ts` | The service worker and its headers |

Also in `prisma/schema.prisma`: `Follow`, `Notification`, `NotificationPreference`, `PushSubscription`, `Announcement` and the `NotificationType` enum. `web-push` (free, MPL-2.0) sends the messages.
