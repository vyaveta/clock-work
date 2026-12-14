# LinkedIn node

The **Post to LinkedIn** node publishes a post on the workflow owner's **own LinkedIn profile**: text, a link or an image. It is in the **Social** group of the node picker, with the usual input, output and red **On error** output.

It costs nothing. Each user brings their own LinkedIn developer app, so nothing goes in `.env`.

Posting as a **company Page** is not supported: LinkedIn only allows that for apps it has reviewed.

## Set up once (each user)

1. At [linkedin.com/developers](https://www.linkedin.com/developers/apps), create an app. LinkedIn requires a company Page to attach it to; a free Page you create yourself works.
2. On the app's **Products** tab, add **Share on LinkedIn** and **Sign In with LinkedIn using OpenID Connect**.
3. On its **Auth** tab, add the redirect URL `http://localhost:3000/api/linkedin/callback`, or `https://your-domain/api/linkedin/callback` for a deployed app. The setup box inside the app shows the exact address with a copy button.
4. In Clock Work, add a **LinkedIn app** credential with the **Client ID** and **Primary Client Secret**.
5. Add a **Post to LinkedIn** step, press **Connect LinkedIn**, sign in and allow.

LinkedIn's documentation says redirect URLs use HTTPS and does not mention localhost. If LinkedIn refuses the localhost address, open Clock Work through an HTTPS address (a tunnel or your deployed domain) and register that callback instead.

## Sign in again every 60 days

LinkedIn ends the sign-in after 60 days, and an app like this cannot renew it by itself. The step shows the date, warns in the last 7 days, and afterwards the node fails with "The LinkedIn sign-in ended on …". Open the step and press **Reconnect**. A scheduled workflow stops posting until you do, and nothing emails you a reminder.

## What you can post

| Type | What you give it | Limits |
| --- | --- | --- |
| **Text** | The text | Up to 3,000 characters. |
| **Link** | A web address, and text if you like | LinkedIn builds the preview card from the page. |
| **Image** | An upload (JPEG or PNG) or a link to a JPEG, PNG or GIF, and text if you like | Up to 10 MB. |

**Who can see it** is **Anyone** or **Connections**.

The text and links take variables, such as `{{draft}}` for an AI step saved as `draft`. Text is sent as written, with nothing HTML-escaped. Typing `@name` does not tag anyone.

Results (`{{linkedinPost.…}}` if the result is named `linkedinPost`): `url` (the link to the post), `postId` and `name` (the profile it was posted on).

## Rules worth knowing

- **A failed post is not retried automatically**, because retrying one that did go through would publish it twice. If LinkedIn does not answer, or fails on its side, the message says the post may still have gone out: check your profile before running again.
- LinkedIn refuses an exact repeat of something you already posted.
- LinkedIn allows 150 posts a day for each person. Inside a **For each** loop every item publishes its own post, and many posts in a burst read as spam.
- A post cannot be edited or deleted from Clock Work. Do that on LinkedIn.
- Deleting the LinkedIn app credential, or changing its Client ID, disconnects the profile.
- In public copies of a workflow (Explore, forks) the app, the profile and an uploaded image are cleared.

The run history shows the profile and what was posted, with a **View post** link once it is published.

## If it fails

| The message says | Do this |
| --- | --- |
| "did not accept this Client ID and Client Secret" | Open the credential and paste the secret again, then connect. |
| "missing a product", or "did not give permission to post" | Add both products to your LinkedIn app, then connect again. |
| "sign-in ended", or "no longer accepts this sign-in" | Press **Reconnect** in the step. |
| "did not allow this" | Check the app still has **Share on LinkedIn**, then reconnect. |
| "rejected this as a duplicate" | Change the text; it was already posted. |

## Code map

| File | What it holds |
| --- | --- |
| `features/executions/components/linkedin-post/` | Settings and limits (`types.ts`), running the step (`executor.ts`), the editor (`dialog.tsx`, `node.tsx`) |
| `features/linkedin/server/api.ts` | Every LinkedIn call and the error wording |
| `features/linkedin/server/oauth.ts`, `app/api/linkedin/` | The sign-in popup (`connect`, `callback`) |
| `features/linkedin/actions.ts` | What the editor sees of a connection, and disconnecting |
| `features/linkedin/components/` | The connect panel, the post preview and the setup steps |
| `lib/oauth-popup.ts` | The sign-in result page, shared with Meta |

Also: the `LINKEDIN_APP` credential type, the `linkedin_account` table (tokens are stored encrypted), the node type `LINKEDIN_POST` (migration `20261214090000_linkedin_node`; run `npx prisma migrate deploy` on every database), and the usual node registrations (`executor-registry.ts`, `node-components.ts`, `node-selector.tsx`, `node-labels.ts`, the history files, `lib/workflow-variables.ts`).

Posts go through LinkedIn's `/v2/ugcPosts` and `/v2/assets`, which it documents for **Share on LinkedIn**. The newer `/rest/posts` needs a dated version header that stops working about a year on.
