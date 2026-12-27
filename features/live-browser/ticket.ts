import "server-only"
import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto"
import { thisPlace } from "@/features/computers/server/place"
import { TICKET_MS } from "./protocol"

/**
 * What the Browser page shows the program on someone's computer, to prove who is looking. It is signed, so nothing has
 * to be saved: the program hands it back to the app, which says whether it was made for the owner of that computer.
 */

function key() {
  const secret =
    process.env.CREDENTIAL_ENCRYPTION_KEY || process.env.BETTER_AUTH_SECRET
  if (!secret)
    throw new Error(
      "CREDENTIAL_ENCRYPTION_KEY or BETTER_AUTH_SECRET must be set"
    )
  // A key of its own, so that a ticket can't pass for anything else that is signed.
  return createHash("sha256").update(`live-browser-ticket:${secret}`).digest()
}
const sign = (userId: string, until: string, once: string) =>
  createHmac("sha256", key())
    .update(JSON.stringify([userId, thisPlace(), until, once]))
    .digest("base64url")

export function makeTicket(userId: string, now = Date.now()) {
  const until = String(now + TICKET_MS)
  const once = randomBytes(12).toString("base64url")
  return [until, once, sign(userId, until, once)].join(".")
}

/** Whether a ticket was made for this account, by this copy of the app, and is still good. */
export function isTicketOf(userId: string, ticket: string, now = Date.now()) {
  const [until = "", once = "", signature = "", ...rest] = ticket.split(".")
  if (rest.length || !/^\d{13}$/.test(until) || Number(until) < now)
    return false
  const given = Buffer.from(signature)
  const right = Buffer.from(sign(userId, until, once))
  return given.length === right.length && timingSafeEqual(given, right)
}
