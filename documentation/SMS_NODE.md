# Send SMS node (Twilio)

**Send SMS** sends a text message to a phone number from a workflow, once or to every row of a list. It is in the **Chat** group of the node picker, with the usual input, output and red **On error** output.

The classic use: a shop owner or sales person keeps their customers in a Google Sheet and wants to text all of them about a product or an offer. A **For each item** step goes through the rows, and **Send SMS** inside it sends each person their own text, with their name and number filled in from their row. See [the example](#example-text-every-customer-in-a-google-sheet).

Texts go **from the user's own Twilio account**, and nothing goes in `.env`: each user saves their own Twilio Account SID and Auth Token under **Credentials**. Twilio bills that account for each text. **Clock Work adds nothing.**

**Why Twilio.** One web call sends a text, a free trial comes with credit, and it reaches phones in most countries. The other services looked at (Vonage, Plivo, Telnyx, Textbelt, and apps that use your own phone as the sender) are not free for sending to a list either, and carry the same country rules, so none was simpler.

---

## Set up once

1. Sign up at the [Twilio Console](https://console.twilio.com). A free trial comes with some credit.
2. On the Console's home page, copy the **Account SID** (it starts with `AC`) and the **Auth Token** (press **Show**).
3. Get a sender. Under **Phone Numbers**, **Manage**, **Buy a number**, choose a number that can send SMS (a trial account gets one free). A **Messaging Service** ID (it starts with `MG`) works too, and so does a **sender name** of up to 11 characters, such as `ACME`, in the countries that allow one.
4. In Clock Work: **Credentials**, **New credential**, **Twilio** under **Chat apps**. Paste the **Account SID**, the **Auth Token** and the sender as **Send from**. The same steps are shown beside the form.
5. Saving asks Twilio about the account, so a wrong pair, a suspended or closed account, a number that is not one of this account's numbers, a number that cannot send SMS, or a Messaging Service that does not exist is refused at once, and the message names the field. If Twilio cannot be reached, nothing is checked and the credential is saved as it is.

One credential has one sender. To text from two numbers, save two credentials and choose one in each step. Only the Account SID and Auth Token pair is supported, not Twilio's API keys.

**A trial account** can only text numbers you have **verified** in the Console (**Phone Numbers**, **Verified Caller IDs**), and starts every text with a line saying it came from a trial. Upgrading the account lifts both. Try the whole workflow on your own number first.

---

## Settings

| Setting | What it does |
| --- | --- |
| **Twilio account** | The saved credential: the Account SID, the Auth Token and the sender the texts come from. |
| **Send to** | The person's number **with its country code**, like `+91 98765 43210`. It can hold variables, such as `{{person.Phone}}`. See [how a number is read](#how-a-number-is-read). |
| **Country code for numbers without one** | Optional, like `+91`. A number that starts with `+` or `00` is used as it is. One that does not, like `98765 43210`, gets this country code in front. Left empty, such a number is refused. |
| **Text** | What to send, up to **1,600 characters**. It can hold variables. Under the box the dialog says how many characters it has and how many parts that is. |
| **Add an opt-out line** | Ends every text with `Reply STOP to opt out.` on a line of its own. The line counts toward the length. On US and Canadian numbers Twilio handles a STOP reply itself and stops texting that person. |
| **Save the result as** | `sms` unless you change it. |

The dialog shows a phone-style preview of the text, with the variables highlighted, and the variables from earlier steps as chips that insert themselves where the cursor was.

---

## Example: text every customer in a Google Sheet

```
Manual trigger → Google Sheets (read) → For each item ─ Each item ──→ Send SMS
                                                      └ Once complete → Gmail (to yourself)
```

The sheet has a header row, and one customer in each row below it:

| Name | Phone |
| --- | --- |
| Asha | +91 98765 43210 |
| Ben | 4155552671 |

1. **Google Sheets**: read the rows and name the variable `sheet`. The rows come out as `{{sheet.rows}}`, each one an object keyed by your column names.
2. **For each item**: set **List to go through** to `{{sheet.rows}}` and **Call each item** to `person`. Set **If an item fails** to **Skip it and carry on**, so one bad number does not stop the other customers.
3. Connect **Each item** to **Send SMS**. Choose the Twilio account, set **Send to** to `{{person.Phone}}` and **Text** to, for example, `Hi {{person.Name}}, our festival sale starts today: 20% off everything until Sunday. Show this text in store.` Tick **Add an opt-out line**. If some numbers have no `+` (like Ben's), set **Country code for numbers without one** to `+1`.
4. Connect **Once complete** to a Gmail step to yourself that says `{{loop.succeeded}} of {{loop.total}} texts were sent`.
5. **Before the real run**, set **Only go through the first** in the For each step to 3, put your own number in the first rows, and look at the run history. Then clear that setting.

The run history shows each row's number and text, and a row that failed says why (a landline, a number someone opted out of, a blank cell). The same works for any list: one number on each line of a list you type, or a list sent to a **Webhook trigger**.

To text **one customer each time a row is added** to the sheet, there is no loop: start the workflow from the **Google Sheets trigger** and put its columns in **Send SMS**, such as `{{googleSheet.row.Phone}}` (use your own column names; the dialog's variable chips list them).

---

## How a number is read

People write numbers in many ways, and Twilio wants one: `+`, the country code and the digits. Spaces, dots, dashes, brackets, slashes and a leading `00` (which means `+`) are accepted and dropped, and so is the `(0)` in `+44 (0)20 7946 0958`.

A number with no `+` or `00` is a local one. With a **country code** set, it gets that code in front, after the `0` that local numbers start with in most countries (Italian numbers keep theirs). A number that already starts with the country code and has the length numbers have in that country, like `919876543210` with `+91` set, is taken as written, which is how a spreadsheet often hands over a number it has turned into a plain figure. Without a country code a number like that is refused, because the country cannot be guessed.

The result must have 8 to 15 digits. Anything else stops that text before it is sent, with a message that shows what could not be read.

---

## Length and what a text costs

A text is cut into **parts** by the phone network, and Twilio bills **each part** as a text of its own.

| The text has | One part holds | Each part of a longer text holds |
| --- | --- | --- |
| Only letters, digits and common punctuation (the basic SMS alphabet, "GSM-7") | 160 characters | 153 |
| Any character outside it: a curly quote `“ ”` or apostrophe `’`, an accent like `á` or `ç`, an emoji, a letter of most Indian languages ("Unicode") | 70 characters | 67 |

**One such character makes the whole text Unicode**, so a 100-character offer typed with a curly apostrophe takes two parts instead of one. The dialog shows which characters did it, and says so when a text is 4 parts or more. Plain quotes and letters keep it at 160. Words from variables only get their length when the workflow runs, so the dialog counts only what is written out, and says so.

A text can be up to 1,600 characters. A longer one is refused before anything is sent. Twilio's price for a text depends on the country: see [SMS pricing](https://www.twilio.com/en-us/sms/pricing).

---

## Results

`{{sms.…}}` if saved as `sms`:

| Name | What it holds |
| --- | --- |
| `sent` | `true` when Twilio took the text for sending. |
| `sid` | Twilio's ID of the text, starting with `SM`. Look it up in the Console's message log. |
| `status` | `queued` when Twilio took it for sending. |
| `to` | The number it was sent to, in the international form. |
| `from` | The number or name it was sent from. Empty for a Messaging Service until it has picked a sender. |
| `segments` | How many parts it was sent as. |

**`sent` means Twilio took the text. It is not a delivery report:** the step does not wait to hear whether the phone received it. The Console's message log shows that.

---

## In a loop, and when something goes wrong

- Inside **For each**, every item sends its own text, and each text is about two steps of the run. A run holds about 1,000 steps, so a loop can text roughly **450 customers**. A longer list is refused before anything is sent, with a message that says how many steps it would need. Use one sheet or tab for each batch of customers. See [For each](./LOOP_AND_WEBHOOK_NODES.md).
- **Nothing removes a number that is in the list twice.** It is texted twice. Remove duplicates in the sheet first.
- Twilio limits how fast a sender can send. When it says "slow down", or that the sender has too many texts waiting, the step waits as long as Twilio asks and tries again, a few times at most; a wait of more than 8 seconds (up to 2 minutes) is a real pause. If it keeps saying so, the step fails: add a **Delay** step after **Send SMS** inside the loop.
- **A text is never sent twice.** It is only tried again when Twilio said it did **not** take it: "slow down", or "too many waiting". Everything else is final. If Twilio fails on its own side, or does not answer within 20 seconds, the text may or may not have gone out, so the step fails with "The text may still have been sent: check Twilio's message log … before running this again."
- Use the red **On error** output to react, for example by emailing yourself `{{lastError.message}}`. With **Skip it and carry on**, a failed row is noted and the next customer is texted.

## If it fails

| The message says | Do this |
| --- | --- |
| "does not accept this Account SID and Auth Token" | One of them is wrong, or the Auth Token was changed in the Console. Open the credential and paste both again. |
| "not active: it is suspended or closed" | Check the account in the Twilio Console. |
| "is not a phone number" or "not a valid phone number" | Write the number with its country code, or set **Country code for numbers without one**. In a loop, find that row in the run history. |
| "The number is empty" or "The text is empty" | A variable had no value, for example a blank cell. |
| "trial account can only text numbers you have verified" | Verify the number under **Verified Caller IDs**, or upgrade the account. |
| "replied STOP" | That person opted out. Twilio will not text them until they reply START. |
| "not allowed to send texts to that country" | Switch the country on under **Messaging**, **Settings**, **Geo permissions** in the Console. |
| "not a mobile number" | A landline or another number that cannot receive texts. |
| "cannot send from this sender to that number" | The sender cannot reach that country or carrier. Some countries need a registered sender (see below). |
| "does not accept the sender" or "cannot send this text" | Open the credential and check **Send from**: it must be a text-capable number of this account, a Messaging Service ID, or a sender name your country allows. |
| "going to the same number it is sent from" | **Send to** holds the sender's own number. |
| "longer than the 1,600 characters" | Shorten the text. |
| "limiting how fast" or "too many texts waiting" | The step already waited and tried again. Add a **Delay** inside the loop. |
| "may still have been sent" | Look in the Console's message log before running it again. |
| "Choose the Twilio account" | The step has no credential yet. Open it and choose one. |
| "Twilio did not send the text (21…)" | Look the code up in Twilio's list of error codes. |

## Rules worth knowing

- **Only text people who agreed to hear from you.** Sending to people who did not is against Twilio's rules and the law in most countries, and it can get the account closed.
- **Some countries need a registered sender** before texts get through. The United States needs registration of your business and what you send for ordinary numbers ([A2P 10DLC](https://www.twilio.com/docs/messaging/compliance/a2p-10dlc)). India needs the sender and the message wording registered ([DLT](https://www.twilio.com/en-us/guidelines/in/sms)). Other countries have their own rules, so check Twilio's guidelines for the country before texting a long list. Twilio handles that registration with you, and Clock Work cannot do it for you.
- **The Auth Token is a secret.** It is stored encrypted and only its end is shown again. It is read inside the step and never returned from it (what a step returns is stored by Inngest), and it is kept out of messages and logs. The Account SID is not secret and is shown with the credential.
- The run history keeps the number and the text of each SMS that was sent, as it does for other messages. **Public copies** of a workflow (Explore, forks) lose the number in **Send to**, since it can be a customer's.
- Calls go only to `api.twilio.com` (and `messaging.twilio.com`, to check a Messaging Service when a credential is saved). Redirects are not followed, and a call gives up after 20 seconds.
- The node **sends only**. There are no pictures (MMS), no reading of replies, and no trigger for an incoming text yet.
- Deleting a credential stops every step that uses it until you choose another one.

## Code map

| File | What it holds |
| --- | --- |
| `features/chat/sms.ts` | The rules the service shares with the screens: reading a phone number and a sender, counting the parts a text is billed as, the request body, and what each of Twilio's answers means |
| `features/chat/server/twilio.ts` | The calls themselves (no redirects, 20 second limit), checking an account and its sender when a credential is saved, and loading the saved token inside the step |
| `features/chat/server/deliver.ts` | One step for each text, and the waiting when Twilio says "slow down" (shared with the other chat nodes) |
| `features/executions/components/sms-message/` | Settings and checks (`config.ts`), running the step (`executor.ts`), the editor (`dialog.tsx`, `node.tsx`) |
| `features/chat/components/chat-preview.tsx` | The phone-style preview in the editor |
| `features/credentials/` | The credential type (`credential-types.ts`), saving and checking it (`server/routers.ts`), the form and its setup steps (`components/credential-form.tsx`) |
| `features/executions/lib/timeline.ts`, `features/explore/server/public-data.ts` | "Sent as an SMS in 3 parts" in the run history, and clearing the number from public copies |

Also: the node type `SMS_MESSAGE` and the credential type `TWILIO` (migration `20261220120000_sms_twilio_node`; run `npx prisma migrate deploy` on every database), the logo `public/logos/twilio.svg`, and the usual node registrations (`executor-registry.ts`, `node-components.ts`, `node-selector.tsx`, `node-labels.ts`, the history files, `lib/workflow-variables.ts`).
