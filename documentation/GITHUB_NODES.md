# GitHub nodes (trigger and actions)

Two nodes work with GitHub. Both use free GitHub features, and Clock Work adds no charge.

- **GitHub trigger** (in the **Triggers** group) starts a workflow when something happens in a repository: a push, a new issue, a comment, a pull request opened or merged, a release or a star.
- **GitHub** (in the **Web** group) does one thing on a repository: create, comment on, label, assign, close or reopen an issue, list issues or pull requests, read a file, publish a release, start a GitHub Actions workflow, or star a repository.

---

## Set up once (the GitHub node)

1. Open [GitHub token settings](https://github.com/settings/personal-access-tokens/new) and create a **fine-grained token**. Choose the repositories it may use and the permissions the steps need: **Issues** and **Pull requests** (read and write), **Contents** (read, for reading a file; write for releases), **Actions** (write, to start a workflow).
2. In Clock Work: **Credentials**, **New credential**, **GitHub**. Paste the token. Saving asks GitHub whose token it is, so a wrong or expired token is refused at once. If GitHub cannot be reached, nothing is checked and the token is saved as it is.
3. The token is encrypted. It is read inside the step that uses it and never kept in a run's data.

Classic tokens (`ghp_`) work too. A token that does not look like one only gets a warning.

## Set up once (the GitHub trigger)

1. Add the **GitHub** trigger and save the workflow. Its settings show a URL.
2. In the repository: **Settings → Webhooks → Add webhook**. Paste the URL as the **Payload URL**, choose **application/json**, leave the secret empty (the URL is the secret) and choose **Let me select individual events**. The trigger's settings list which boxes to tick.
3. GitHub sends a test ping when the webhook is added. The URL answers it, and a green tick shows in GitHub.

On a local computer the URL only works through a public tunnel: set `NEXT_PUBLIC_APP_URL` to the tunnel's address and restart Clock Work.

---

## The GitHub trigger

| Event | Starts when |
| --- | --- |
| Code is pushed | Commits are pushed to a branch (not a deleted one). An optional branch name limits it to one branch. |
| An issue is opened | A new issue is created. |
| A comment is added | Someone comments on an issue or a pull request. |
| A pull request is opened | A pull request is opened or reopened. |
| A pull request is merged | A pull request is closed by merging it. |
| A release is published | A release goes live. |
| Someone stars the repository | A new star. |

Choose none to start on any of these. Everything else GitHub sends (labels changing, edits, reviews…) is answered with 200 and ignored, so GitHub does not show it as failed.

What the workflow receives, as `{{github.…}}`: `event`, `eventType`, `action`, `repo`, `repoUrl`, `sender`, `number`, `title`, `body`, `url`, `branch`, `commits` (each with `id`, `message`, `author`, `url`), `headMessage`, `labels` and `deliveryId`. It is a small summary on purpose: a run starts from an event that holds 256 KB, and a push can carry thousands of commits (the first 20 are kept).

**Safety.** The URL carries a signature that is bound to the trigger's node, so each trigger has its own address and a copy of a workflow gets a new one. It is the only credential: anyone with the URL can start the workflow, like the Webhook trigger. A delivery over 5 MB is turned away, at most 60 deliveries a minute are accepted per trigger, and the owner's execution limit applies.

---

## The GitHub node

| Action | Needs | Result |
| --- | --- | --- |
| Create an issue | repository, title; body, labels, assignees optional | `number`, `url`, `title`, `id` |
| Comment on an issue or pull request | repository, number, text | `id`, `url` |
| Add labels | repository, number, labels | `labels` |
| Assign people | repository, number, usernames | `assignees` |
| Close / reopen an issue | repository, number | `number`, `state`, `url` |
| List issues | repository; open, closed or all; labels; how many (up to 100) | `count`, `items` |
| List pull requests | repository; open, closed or all; how many | `count`, `items` |
| Read a file | repository, path; branch, tag or commit | `content`, `sha`, `size`, `url` |
| Create a release | repository, tag; name, text, pre-release | `id`, `url`, `tag` |
| Run a GitHub Actions workflow | repository, workflow file, branch or tag | `dispatched` |
| Star a repository | repository | `starred` |

The repository is `owner/name` or any link into it. An issue number can be written `12`, `#12` or as the issue's link. Every setting can hold `{{variables}}`.

To go through a list, put another step inside a **For each item** step: `{{github.items}}` from **List issues** works as its list.

### Safety and limits

- **A change is asked for once.** When GitHub does not answer, an issue or comment may or may not have been made, so the step stops and says so instead of making it twice. A busy answer (429, 5xx, rate limit) means nothing was done and is tried again.
- A file is read as text, up to 100,000 characters, and a file over 1 MB is refused.
- GitHub lists pull requests among issues; **List issues** leaves them out.
- A failed call names the cause in plain words: a bad token, a repository the token cannot see (GitHub answers 404 for those), or a missing permission.

### Sharing

A public workflow hides the repository, issue numbers, titles, text, labels, usernames, paths and tags of a GitHub step, unless one is only a `{{variable}}`. The token is never part of a workflow.

---

## Code map

| File | What it does |
| --- | --- |
| `features/github/config.ts` | Settings, checks, the list of actions, repository parsing, and the trigger's event matching and summary (`classifyGithubEvent`, `slimGithubEvent`) |
| `features/github/server/api.ts` | The GitHub client: the request each action makes, how answers are read, errors in plain words, token check |
| `features/executions/components/github/` | The node, its settings dialog and its executor |
| `features/triggers/github-trigger/` | The trigger node, dialog, executor and the actions that make its URL |
| `app/api/webhooks/github/[nodeId]/[signature]/route.ts` | Receives GitHub's deliveries |
| `inngest/channels/github-trigger.ts` | Live status of the trigger |
| `features/credentials/` | The GitHub credential type and its check |
| `prisma/migrations/20261221120000_google_docs_github_nodes/` | Adds `GITHUB` to `CredentialType` and `GITHUB`, `GITHUB_TRIGGER`, `GOOGLE_DOCS` to `NodeType` |
