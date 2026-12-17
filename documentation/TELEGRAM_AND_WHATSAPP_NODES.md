# Telegram and WhatsApp nodes

**Send to Telegram** and **Send on WhatsApp** send a message from a workflow, once or for each item of a list. They are in the **Chat** group of the node picker, with the usual input, output and red **On error** output.

Both send **from the user's own account**, and nothing goes in `.env`: each user saves their own Telegram bot token or WhatsApp access token under **Credentials**.

| | Telegram | WhatsApp |
| --- | --- | --- |
| Costs | Nothing. Telegram does not charge for bots. | Clock Work adds nothing. Meta bills **your own WhatsApp Business account** for some messages, mostly templates ([pricing](https://developers.facebook.com/docs/whatsapp/pricing)). |
| Sends | Text, a picture, a file or a video | Text, an approved template, a picture or a document |
| To | A person, a group or a channel | A person, by phone number |
| Setup | A bot from BotFather, about a minute | An app in Meta for Developers, longer (see below) |

---

## Telegram

### Set up once

1. In Telegram, open **BotFather**, the official bot for making bots, and send `/newbot`. Choose a name and a username that ends in `bot`.
2. BotFather replies with a **token** like `123456789:AAH…`. In Clock Work: **Credentials**, **New credential**, **Telegram** under **Chat apps**. Paste the token and save. The same steps are shown beside the form.
3. Saving asks Telegram who the bot is (`getMe`), so a wrong or revoked token is refused at once, and the bot's `@username` is shown on the credential. If Telegram cannot be reached, nothing is checked and the token is saved as it is.

A bot can only write to a person who **opened it and pressed Start**, to a group it was **added to**, or to a channel where it is an **admin that may post**. A bot cannot start a conversation on its own.

### Send to Telegram

| Setting | What it does |
| --- | --- |
| **Telegram bot** | The saved credential. |
| **Chat** | Where to send: a person's or group's **number** (a group's starts with `-`), or a channel's `@username`. It can hold variables. A person's `@username` does not work, only their number. The **Find my chats** button lists the chats that wrote to your bot lately, so the number can be picked instead of dug out of Telegram. |
| **Send** | **Text**, **Picture**, **File** or **Video**. |
| **Message** | The text, or the caption of a picture, file or video (up to 1,024 characters). |
| **Link** | For a picture, file or video: its public web address. Telegram fetches it itself, so it cannot be an address on your own computer or network. Limits: pictures 5 MB, files and videos 20 MB. |
| **Format** | **Plain text** (default), **Markdown** (what an AI writes: `**bold**`, `_italics_`, `` `code` ``, links, lists) or **Telegram HTML**. |
| **Send without a sound** | The message arrives silently. |
| **Show link previews** | On by default; only for text. |
| **Save the result as** | `telegram` unless you change it. |

**Length.** Telegram takes 4,096 characters per message. A longer text is sent as several messages in order, cut at a paragraph break, then a line break, then a space, up to **5 messages**. Longer text fails before the first one is sent. Telegram HTML is sent as **one** message, because cutting it would break its tags.

**Markdown** is turned into Telegram's HTML, with code shown as code. If the result cannot be read by Telegram (for example a stray tag), nothing was sent, so the text goes out once more as you wrote it, rather than failing the run over a stray asterisk.

**Results** (`{{telegram.…}}` if saved as `telegram`): `sent` (true), `messageId` (the first, if it went in parts), `chatId`, `chatName` (the title, `@username` or the person's name), `url` (a link to the message, only in a public channel or group) and `parts`.

---

## WhatsApp

### Set up once

1. In [Meta for Developers](https://developers.facebook.com/apps/), make an app and add the **WhatsApp** product.
2. Open **WhatsApp**, then **API Setup**. Meta gives a **free test phone number** and shows its **Phone number ID**: a long number, not the phone number itself.
3. In Clock Work: **Credentials**, **New credential**, **WhatsApp**. Paste the **Phone number ID** and an **access token**. Saving checks them with Meta.
4. The temporary token on the API Setup page **stops working within a day**. For a workflow that keeps running, make a permanent one with a **system user** in Business Settings, with the permission `whatsapp_business_messaging`.

A **test number** can only message up to **5 numbers** that you add under **To** on the API Setup page and confirm with a code. To message anyone, add your own business phone number to the WhatsApp account.

### Send on WhatsApp

| Setting | What it does |
| --- | --- |
| **WhatsApp account** | The saved credential. |
| **To** | The phone number **with its country code**, like `+91 98765 43210`. Spaces, dashes, brackets and a leading `00` are accepted and dropped. A number that starts with `0` has no country code, which cannot be guessed, so it is refused. It can hold variables. |
| **Send** | **Text**, **Template**, **Picture** or **Document**. |
| **Message** | The text (up to 4,096 characters), or the caption of a picture or document (up to 1,024). |
| **Template name** and **Language** | For a template: its name and language code (`en_US`) exactly as they are in WhatsApp Manager. A name has lowercase letters, numbers and underscores only. |
| **Template values** | The values for the template's `{{1}}`, `{{2}}` …, in order, up to 10. Each is cut to one line with no long runs of spaces, because Meta refuses the whole message otherwise. |
| **Link** and **File name** | For a picture or document: its public web address (not on your own computer or network), and optionally the name it shows when opened. |
| **Show link previews** | Off by default; only for text. |
| **Save the result as** | `whatsapp` unless you change it. |

**The 24-hour rule.** WhatsApp lets a business send free text, pictures and documents only to someone who **wrote to it in the last 24 hours**. To start a conversation, or after 24 hours, send a **Template**: a message Meta approved in advance, with `{{1}}`-style gaps. A text sent outside the window fails with a message that says so.

**Results** (`{{whatsapp.…}}`): `sent` (true), `messageId`, `to` (the number as WhatsApp knows it) and `status` (`accepted`). **`sent` means WhatsApp took the message for sending. It is not a delivery report:** the step does not wait to hear whether the person received or read it.

---

## In a loop, and when something goes wrong

- Inside **For each**, every item sends its own message, and each message is one step of the run. A run holds about 1,000 steps, so a loop can message roughly **450 items**. A longer list is refused before anything is sent. See [For each](./LOOP_AND_WEBHOOK_NODES.md).
- Both services limit how fast messages can go. When one says "slow down", the step waits as long as it asks and tries again, a few times at most; a wait of more than 8 seconds (up to 2 minutes) is a real pause. If it keeps saying so, the step fails: add a **Delay** step after the message inside the loop.
- **A message is never sent twice.** It is only tried again when the service said it did **not** take it: "slow down", or "not answering" from the gateway in front of it (502, 503). Everything else is final. If the service fails on its own side, or does not answer within 20 seconds, the message may or may not have gone out, so the step fails with "The message may still have been sent: check … before running this again."
- Use the red **On error** output to react, for example by emailing yourself `{{lastError.message}}`.

## If it fails

| The message says | Do this |
| --- | --- |
| "does not accept this bot token" | The token is wrong or was revoked in BotFather. Replace the credential. |
| "A bot cannot start a conversation" | The person has to open your bot and press **Start** first. |
| "blocked your bot" | The person blocked the bot. Nothing can be sent to them. |
| "no longer in this chat" or "not allowed to post" | Add the bot again. A channel needs it as an admin that may post. |
| "cannot find this chat" | Check the number. A person must have pressed Start; a group or channel needs the bot added. |
| "became a supergroup" | Telegram gave the group a new number, which the message gives. Use it in the step. |
| "Telegram could not fetch the …" | The link has to be a public link straight to the file, within the size limit. |
| "Meta does not accept this access token" | It is wrong or expired. Make a permanent token with a system user. |
| "not on the allowed list" | A test number only messages the numbers you added under API Setup, **To**. |
| "More than 24 hours have passed" | Choose **Template** instead of text, a picture or a document. |
| "has no template with this name" | Copy the template's name and language from WhatsApp Manager. It must be approved. |
| "template values do not match" | Give one value for each `{{1}}`, `{{2}}` … in the template's text. |
| "payment problem" | Add a payment method in Meta Business Manager. |
| "cannot find this phone number ID" | Copy the **Phone number ID** from API Setup again. |
| "may still have been sent" | Look in the chat before running it again. |
| "Choose the … bot / account" | The step has no credential yet. Open it and choose one. |

## Rules worth knowing

- **The token is a secret.** It is stored encrypted and only its end is shown again. Telegram's token becomes part of the address of every call, so it is checked against the shape of a real token before use, kept out of messages and logs, never returned from a step (what a step returns is stored by Inngest), and cleared from public copies of a workflow (Explore, forks).
- Calls go only to `api.telegram.org` and `graph.facebook.com`. Redirects are not followed, and a call gives up after 20 seconds.
- The nodes **send only**. They do not read replies, and there is no trigger for an incoming Telegram or WhatsApp message yet.
- WhatsApp templates with **named** parameters (`{{first_name}}`) are not supported yet, only numbered ones (`{{1}}`).
- Deleting a credential stops every step that uses it until you choose another one.

## Code map

| File | What it holds |
| --- | --- |
| `features/chat/telegram.ts`, `whatsapp.ts` | The rules both services share with the screens: chat and phone numbers, splitting long text, Markdown to Telegram HTML, the request bodies, and reading each service's answers |
| `features/chat/server/telegram.ts`, `whatsapp.ts` | The calls themselves (no redirects, 20 second limit), checking a token, finding a bot's chats, and loading the saved token inside the step |
| `features/chat/server/deliver.ts` | One step for each message, and the waiting when the service says "slow down" (shared with Discord and Slack) |
| `features/executions/components/telegram-message/`, `whatsapp-message/` | Settings and checks (`config.ts`), running the step (`executor.ts`), the editor (`dialog.tsx`, `node.tsx`) |
| `features/credentials/` | The two credential types (`credential-types.ts`), saving and checking them and `telegramChats` (`server/routers.ts`), the form and its setup steps (`components/credential-form.tsx`) |

Also: the node types `TELEGRAM_MESSAGE` and `WHATSAPP_MESSAGE` and the credential types `TELEGRAM_BOT` and `WHATSAPP` (migration `20261217230000_telegram_whatsapp_nodes`; run `npx prisma migrate deploy` on every database), the logos in `public/logos/`, and the usual node registrations (`executor-registry.ts`, `node-components.ts`, `node-selector.tsx`, `node-labels.ts`, the history files, `lib/workflow-variables.ts`).
