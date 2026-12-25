# Google Calendar and Google Meet nodes

The **Google Calendar** node adds, finds, changes and deletes events in the workflow owner's Google Calendar. It is in the **Google** group of the node picker, with the usual input, output and red **On error** output.

The **Google Meet** node is the short way to schedule a meeting and get its link ([below](#google-meet-node)).

They cost nothing and need no API key: the user signs in with Google. One connection covers both.

## Set up Google once (you, the app owner)

In Google Cloud Console, for the project whose OAuth client is in `.env`:

1. **APIs & Services → Library**: enable **Google Calendar API**.
2. **OAuth consent screen → Data access**: add `https://www.googleapis.com/auth/calendar.events` and `https://www.googleapis.com/auth/calendar.calendarlist.readonly`.

Neither is on Google's list of **restricted** scopes, unlike the Gmail-reading and whole-Drive permissions (`GOOGLE_DRIVE_AND_GMAIL_TRIGGER.md`). Access to calendar events counts as **sensitive**; the Data access page shows which group each scope is in as you add it. While the app is in **Testing**, only test users can connect and Google expires their access after 7 days. An app published without verification shows a warning screen and is limited to 100 users. Verification for sensitive scopes does not include a security assessment.

The Calendar API is free at its default limits. Don't enrol the project in Google's paid "Scaled" quota tier.

Each user connects Google again once, from the panel at the top of the step. The first permission is for events. The second only fills the **Calendar** list, so a user who declines it can still use their own calendar.

## What it can do

| Operation | What you give it | Result (`{{calendar.…}}` if the result is named `calendar`) |
| --- | --- | --- |
| **Create an event** | Title and start. Optional: end or length (30 minutes unless changed), location, description, guests, a Google Meet link. | `id`, `link`, `meetLink`, `title`, `start`, `end`, `guests` |
| **Find events** | Today, tomorrow, the next 7 or 30 days, or your own dates. Optional words to look for. At most 1 to 100 (10 unless changed). | `agenda`, `count`, `events` |
| **Update an event** | The event's id or link, and only what should change. Guests you type are added to the ones already there. | the same as Create |
| **Delete an event** | The event's id or link. | `id`, `deleted`, `alreadyDeleted` |

Every field takes variables. Text is plain text: nothing is HTML-escaped. **Calendar** picks the account's own calendar or another one it can see (for changes, another one it can edit).

`agenda` is ready to drop into an email, one line per event:

```
Tue 15 Dec, 15:00–15:30: Standup (Room 4)
Wed 16 Dec, all day: Public holiday
```

`events` is a list for **For each item** or an AI prompt. Each has `id`, `title`, `start`, `end`, `allDay`, `location`, `description`, `link`, `meetLink`, `guests` and `organizer`.

## Google Meet node

Books a meeting on the owner's own calendar with a Meet link, for a later step to send.

| You give it | Result (`{{meet.…}}` if the result is named `meet`) |
| --- | --- |
| Title and start. Optional: length (30 minutes unless changed), time zone, guests, description. | `meetLink`, `start`, `end`, `title`, `link`, `id` |

**Send the link by email**: a trigger → Google Meet → Gmail, with `{{meet.meetLink}}` in the body and the person in **To**:

```
Hi {{googleForm.responses.[Name]}},

Your interview is booked for {{meet.start}}.
Join here: {{meet.meetLink}}
```

- Guests are optional. If you add them, Google emails them its own invitation; turn that off when the Gmail step sends the link.
- `start` and `end` are written like `2026-12-15T15:00:00+05:30`.
- If Google saves the event but gives no Meet link, the step fails and is retried. A retry reads the same event, so it never books a second meeting.
- To move or cancel the meeting later, give `{{meet.id}}` to the Calendar node.

## Dates and times

Typed or from a variable, these are understood:

| Written | Means |
| --- | --- |
| `2026-12-20 15:00`, `2026-12-20 3pm` | that time in the step's time zone |
| `today 17:00`, `tomorrow 9am` | the same, counted from when the step runs |
| `in 30 minutes`, `in 2 hours`, `in 3 days` | from when the step runs |
| `2026-12-20`, `tomorrow` | the whole day |
| `15 December 2026 3pm`, `December 15, 2026` | the same forms with month names |
| `2026-12-20T15:00:00+05:30`, an email's `Date:` | exactly that moment |

A form like `12/01/2026` means different days to different people, so it is refused and the step fails with a message. If an AI node extracts dates, ask it for `YYYY-MM-DD HH:mm`.

The **time zone** starts as the browser's zone of whoever sets the step up, and is used for every time without its own offset. Results come back in that zone too.

For a whole-day event, `end` (given or returned) is the **last day**, not the day after.

## Rules worth knowing

- **Guests are emailed** an invitation, a change or a cancellation by default. Each operation has a switch to turn that off.
- **Update** changes only the fields you fill in. A new start without a new end keeps the event's length.
- **No duplicates**: a new event's id is chosen before the first attempt, so a retry after a lost answer finds the event instead of adding a second one.
- A variable that comes out **empty** where it matters (title, start, event, guests) stops the step with a message, so it never changes the wrong thing.
- In a **For each** loop, Create uses two steps per item and the other operations one.
- In public copies of a workflow (Explore, forks) the calendar, the event and the time zone are cleared.

## Examples

**Today's agenda by email**: Schedule (every morning) → Google Calendar (Find events, Today) → If/Else (`{{calendar.count}}` greater than 0) → Gmail, with `{{calendar.agenda}}` as the body.

**Book an interview from a form**: Google Form → Google Calendar (Create: start `{{googleForm.responses.[Preferred time]}}`, guests `{{googleForm.respondentEmail}}`, Meet link on) → Gmail to the candidate with `{{calendar.meetLink}}`.

**Is the slot free?** Find events with your own dates set to the slot, then If/Else on `{{calendar.count}}` equals 0. Everything on the calendar in that time counts, including events marked Free; "working location" entries are never listed.

## Code map

| File (`features/executions/components/google-calendar/`) | What it holds |
| --- | --- |
| `config.ts` | Settings, checks, guest and event-link reading, result names |
| `time.ts` | Reading dates and times, time zones |
| `calendar-api.ts` | Every Calendar call |
| `executor.ts` | Filling variables and running the operation |
| `actions.ts` | The list of calendars for the dialog |
| `dialog.tsx`, `node.tsx` | The editor |
| `form-parts.tsx` | The length and time zone fields, shared with Meet |

The Meet node is in `features/executions/components/google-meet/` and uses the Calendar node's checks and calls (node type `GOOGLE_MEET`, migration `20261212120000_google_meet`). [Life Quests](./LIFE_QUESTS.md) uses the same calls to keep the days of a quest in someone's calendar.

Also: the scopes in `features/executions/components/google-sheets/scope.ts`, the connect panel in `features/google/`, the node type `GOOGLE_CALENDAR` (migration `20261212090000_google_calendar`; run `npx prisma migrate deploy` on every database), and the usual node registrations (`executor-registry.ts`, `node-components.ts`, `node-selector.tsx`, `node-labels.ts`, history `meta.tsx`, `lib/workflow-variables.ts`).

There is no calendar **trigger** (start a workflow when an event is coming up or changes). A Schedule trigger with Find events covers daily and hourly checks.
