# Discord and Slack nodes

**Send to Discord** and **Send to Slack** post a message in a channel through a **webhook**. They are in the **Chat** group of the node picker, with the usual input, output and red **On error** output.

They cost nothing. A webhook is a private web address that a channel gives you; anyone who has it can post in that channel, and nothing else. There is no bot to run, no app to get reviewed, no paid plan, and nothing goes in `.env`: each user saves their own webhooks under **Credentials**.

A webhook posts to **one channel**. To post in two channels, save two webhooks and add a step for each.

## Set up once (each webhook)

**Discord**

1. Open the settings of the channel (the cog beside its name), go to **Integrations**, then **Webhooks**, and press **New Webhook**. You need the *Manage Webhooks* permission on the server.
2. Press **Copy Webhook URL**.

**Slack**

1. At [api.slack.com/apps](https://api.slack.com/apps), press **Create New App**, then **From scratch**, and pick your workspace.
2. Open **Incoming Webhooks** and switch it on. Press **Add New Webhook to Workspace**, pick the channel and allow it.
3. Copy the **Webhook URL**. Some workspaces need an admin to approve a new app.

**In Clock Work**

1. **Credentials**, **New credential**, then **Discord** or **Slack** under **Chat apps**. Paste the URL and save. The setup steps above are also shown beside the form.
2. Open the credential and press **Send a test message**. It posts one short line in the channel ("This is a test from Clock Work…"), pings nobody and keeps the webhook's own name and picture, so you know it works before a workflow depends on it.

Only an address of the right service is accepted, and a Discord address pasted into the Slack form is refused with a message that says so.

## Send to Discord

| Setting | What it does |
| --- | --- |
| **Discord webhook URL** | The saved credential. |
| **Message** | The text, with variables such as `{{gemini}}` or `{{item.name}}`. Discord shows `**bold**`, `*italics*`, `` `code` `` and `> quotes`. |
| **Name** and **Picture link** | Optional. Replace the webhook's own name (up to 80 characters) and picture for these messages. Discord has its own rules for names: if it refuses one, the step says what Discord said. |
| **Notify people who are @mentioned** | Off by default. See [Pings](#pings). |
| **Save the result as** | `discord` unless you change it. |

**Length.** Discord takes 2,000 characters per message. A longer text is sent as several messages in order, cut at a paragraph break, then a line break, then a space, up to **5 messages** (10,000 characters). Anything longer fails before the first message is sent, with the length in the message. The dialog says how many messages a text without variables will take.

**Results** (`{{discord.…}}` if saved as `discord`): `sent` (always true), `messageId` and `channelId` (of the first message), and `parts` (how many messages it took).

## Send to Slack

| Setting | What it does |
| --- | --- |
| **Slack webhook URL** | The saved credential. |
| **Message** | The text, with variables. Slack shows `*bold*`, `_italics_`, `` `code` `` and links written `<https://example.com\|a name>`. Up to **40,000** characters. |
| **Turn Markdown into Slack formatting** | On by default, for text an AI wrote. `**bold**` becomes `*bold*`, `[a link](https://…)` becomes a Slack link, `# Heading` becomes a bold line, `~~struck~~` becomes `~struck~`, and `-`, `*` and `+` lists become bullets. Code in backticks is left alone. Turn it off to send the text exactly as written. |
| **Notify people who are @mentioned** | Off by default. See [Pings](#pings). |
| **Save the result as** | `slack` unless you change it. |

Markdown `*italics*` with one asterisk is not converted, so Slack shows it **bold**. Slack's own italics are `_like this_`.

**Results** (`{{slack.…}}`): `sent` (always true). A Slack webhook does not say where the message went, so there is no message id.

## Pings

Text that comes from outside, such as form answers, a scraped page or an AI reply, can contain `@everyone`. So, unless you turn **Notify people who are @mentioned** on:

- **Discord** gets the message with mentions switched off: `@everyone`, `@here` and `<@id>` still show as text, but nobody is notified.
- **Slack** gets `<!channel>`, `<!here>` and `<@U123>` written so that they show as plain text.

Turn it on only for text you wrote yourself.

## In a loop, and when something goes wrong

- Inside **For each**, every item posts its own message. Each message is one step of the run, and a run can hold about 1,000 steps, so a loop can post to roughly **450 items** with one message each. A longer list is refused before anything is posted, and a loop whose messages take several parts stops after the first item if the rest would not fit. See [For each](./LOOP_AND_WEBHOOK_NODES.md).
- Both services limit how fast a webhook can post. When one says "slow down", the step waits as long as it asks and tries again, a few times at most. A short wait is spent inside the step; a wait of more than 8 seconds (up to 2 minutes) is a real pause. If it keeps saying so, the step fails: add a **Delay** step after the message inside the loop.
- **A message is never posted twice.** It is only tried again when the service said it did not take it: "slow down", or "not answering" from the gateway in front of it (502, 503, 504). Everything else is final. If the service fails on its own side (500), or does not answer at all, the message may or may not have gone out, so the step fails with "The message may still have been posted: check the channel before running this again."
- If a long Discord message fails after some of its parts were posted, the message says how many.
- Use the red **On error** output to react, for example by sending yourself an email with `{{lastError.message}}`.

## If it fails

| The message says | Do this |
| --- | --- |
| "does not know this webhook" | It was deleted or revoked, or the address is wrong. Make a new webhook and replace the credential. |
| "is limiting how fast" | The loop posts faster than the service allows. Add a **Delay** step inside the loop. |
| "The message is empty" | The variable in it had nothing in it. |
| "needs N messages" | The Discord text is over 10,000 characters. Shorten it. |
| "may still have been posted" | Look in the channel before running it again. |
| "Choose the … webhook" | The step has no credential yet. Open it and choose one. |
| "was deleted", "could not be read" or "is not a valid address" | The credential the step uses is gone or unreadable. Choose another one in the step, or paste the webhook again under Credentials. |
| "channel … was not found" or "is archived" (Slack) | Create a webhook for another channel and replace the credential. |
| "does not let this app post there" (Slack) | A workspace admin has to allow the app, or the channel (like #general) refuses apps. |
| "did not accept the message" (Discord) | Discord's reason follows, for example a name it does not allow. |

## Rules worth knowing

- **The webhook is a secret.** It is stored encrypted and only its end is shown again (like `discord.com/…/…6789`). It is not written to the run history or to the saved results of a step, and it is cleared from public copies of a workflow (Explore, forks).
- Only `https` addresses of the service are accepted: Discord's `discord.com/api/webhooks/<id>/<token>` (also `discordapp.com`, `ptb.` and `canary.`) and Slack's `hooks.slack.com/services/T…/B…/…`. The address is checked again every time a step runs, and redirects are not followed, so a step cannot be made to send a message anywhere else.
- A webhook can only post. It cannot read, edit or delete messages, reply in a thread or add buttons.
- Deleting a credential stops every step that uses it until you choose another one.

## Code map

| File | What it holds |
| --- | --- |
| `features/chat/webhooks.ts` | Checking a pasted address, and the hint shown instead of it (used by the browser and the server) |
| `features/chat/discord.ts`, `slack.ts`, `failure.ts`, `rules.ts` | Splitting a long Discord text, the payloads, Markdown to Slack, mentions, and reading each service's answers |
| `features/chat/server/send.ts` | The call itself (`postWebhook`: no redirects, a 20 second limit) and `loadWebhook`, which reads the saved address inside the step |
| `features/chat/server/deliver.ts` | One step for each message, and the waiting when the service says "slow down" |
| `features/chat/server/test-message.ts` | The **Send a test message** button |
| `features/chat/components/chat-preview.tsx` | The look-alike preview in the dialogs |
| `features/executions/components/discord-message/`, `slack-message/` | Settings and checks (`config.ts`), running the step (`executor.ts`), the editor (`dialog.tsx`, `node.tsx`) |
| `features/credentials/` | The two credential types (`credential-types.ts`), saving and testing them (`server/routers.ts`), the form and its setup steps (`components/credential-form.tsx`) |

Also: the node types `DISCORD_MESSAGE` and `SLACK_MESSAGE` and the credential types `DISCORD_WEBHOOK` and `SLACK_WEBHOOK` (migration `20261217100000_discord_slack_nodes`; run `npx prisma migrate deploy` on every database), and the usual node registrations (`executor-registry.ts`, `node-components.ts`, `node-selector.tsx`, `node-labels.ts`, the history files, `lib/workflow-variables.ts`).
