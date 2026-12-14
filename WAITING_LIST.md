# Waiting list

When the account limit is reached, people can leave their name and email instead of being turned away. You invite them from the admin panel, with an email sent from your own Gmail.

## What people see

- **Sign-up page** while sign-ups are closed: a waiting list form (name, email, and an optional "what would you use it for?").
- **Sign-up refused mid-way** (the last slot went while they were typing): the same form, with their name and email already filled in.
- **Google on the sign-in page** with no account while closed: the sign-in page says sign-ups are closed and links to the waiting list.

Joining answers the same way whether or not the address already has an account or is already listed, so the form can't be used to find out who uses Clock Work.

## What you do (admin)

**Admin → Waiting list**. The tab shows how many are still waiting.

1. Connect your Gmail at the top of the page (once). It needs only the permission to send.
2. **Email invite** next to a person shows the recipient, your address and where the link points. **Send invite** creates their account (the account limit goes up by one) and emails them a link where they choose a password.
3. The person shows as **Invited**, and as **Joined** once they have set a password.

The menu beside each person has **Get invite link** (to send it yourself by another route) and **Remove from list**.

If the email fails, the account is still made and you're shown the link to copy. **Email again** sends a new link; older ones stop working. A link works once, for 7 days.

The **Accounts** tab also has **Email it from my Gmail** on every invite link you make there.

## Before you invite anyone

Set `NEXT_PUBLIC_APP_URL` to the app's public address (for example `https://clockwork.example.com`). Emailed links start with it. Without it they use the address you're browsing at, and on `localhost` that only works on your computer (the confirm window warns you).

Apply the database change on every database:

```
npx prisma migrate deploy
```

## Limits

- The list holds 500 people and takes 30 new entries an hour, so a script can't fill the database. Raise them in `features/waitlist/server/waitlist.ts`.
- A hidden field catches simple bots. There is no CAPTCHA and the email address isn't verified before you invite it, so check the list before you send.
- Gmail has its own daily sending limit; inviting one person at a time stays far below it.

## Code map

| File (`features/waitlist/`) | What it holds |
| --- | --- |
| `schema.ts` | What the join form accepts |
| `server/waitlist.ts` | Joining, listing, inviting |
| `server/invites.ts` | The email, where links point, sending it |
| `server/routers.ts` | `join` is public; everything else is admin only |
| `components/join-waitlist-form.tsx` | The form on the sign-up page |
| `components/waitlist-panel.tsx` | The admin tab |

Also: the `WaitlistEntry` model (migration `20261212130000_waitlist`), `app/(dashboard)/(rest)/admin/waitlist/page.tsx`, the tab in `features/admin/components/admin-tabs.tsx`, and the email button in `account-dialogs.tsx`. Invite links themselves are the ones the admin panel already used (`features/admin/server/accounts.ts`, `/invite`).
