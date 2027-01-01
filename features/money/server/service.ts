import "server-only"
import { randomUUID } from "node:crypto"
import type { Database } from "@/features/databases/server/postgres"
import { LearningError } from "@/features/learning/server/errors"
import { digitsOf, formatMoney } from "../lib/amount"
import { whenPaid } from "../lib/summary"
import { LIMITS } from "../options"
import type {
  Change,
  Ledger,
  Message,
  PayeeDraft,
  Payment,
  PaymentDraft,
} from "../types"
import { atHome, changeHome, chooseDatabase } from "./home"
import * as library from "./library"

/** What the Money page can do. Every change answers with the whole ledger, so the page never shows something old. */

export type Opened = Ledger & { currency: string }

const gone = (what: string) =>
  new LearningError(
    `That ${what} isn't there any more. It may have been deleted somewhere else.`,
    404
  )
const TOO_MANY = `You can keep up to ${LIMITS.payees} names. Delete some you don't need.`

/** The same transfer was written down before: says where. */
async function alreadySaved(
  database: Database,
  userId: string,
  draft: Pick<PaymentDraft, "txn" | "google">,
  currency: string
) {
  const found = await library.findByReference(database, userId, draft)
  return new LearningError(
    found
      ? `This transaction ID is saved already: ${formatMoney(found.amount, currency)} for ${found.name}, ${whenPaid(found)}.`
      : "A payment with this transaction ID is saved already.",
    409
  )
}

/** Changes something, and reads everything again over the same connection. */
const change = (
  userId: string,
  work: (database: Database, currency: string) => Promise<unknown>
): Promise<Opened> =>
  atHome(userId, async (database, currency) => {
    await work(database, currency)
    return { ...(await library.readLedger(database, userId)), currency }
  })

/** Everything the page shows. `currency` is a guess from the time zone, for the first time. */
export async function openMoney(
  userId: string,
  { currency, zone }: { currency: string | null; zone: string }
): Promise<Opened> {
  await changeHome(userId, { zone, ...(currency ? { currency } : {}) })
  return change(userId, async () => {})
}

export const addPayee = (userId: string, draft: PayeeDraft) =>
  change(userId, async (database) => {
    if (!(await library.insertPayee(database, userId, randomUUID(), draft)))
      throw new LearningError(TOO_MANY, 403)
  })

export const editPayee = (userId: string, id: string, draft: PayeeDraft) =>
  change(userId, async (database) => {
    if (!(await library.updatePayee(database, userId, id, draft)))
      throw gone("name")
  })

export const removePayee = (userId: string, id: string) =>
  change(userId, async (database) => {
    if (!(await library.removePayee(database, userId, id))) throw gone("name")
  })

export const restorePayee = (userId: string, id: string) =>
  change(userId, async (database) => {
    if (!(await library.restorePayee(database, userId, id))) throw gone("name")
  })

export type Upload = { type: string; data: string }

const IMAGES = ["image/jpeg", "image/png", "image/webp"]

/** A picture as it was sent, checked: its first bytes have to be those of a picture. */
export function readImage({ type, data }: Upload) {
  const bytes = Buffer.from(data, "base64")
  const isImage =
    bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ||
    bytes.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) ||
    bytes.subarray(8, 12).toString("latin1") === "WEBP"
  if (!IMAGES.includes(type) || !isImage)
    throw new LearningError("That is not a picture that Pika can read.")
  if (bytes.length > LIMITS.image)
    throw new LearningError("That picture is too large.", 413)
  return { type, bytes }
}

/** Whether the picture is one that was sent in a chat before, or comes along now. */
export type Proof = { upload: Upload } | null

export const addPayment = (
  userId: string,
  draft: PaymentDraft,
  proof: Proof
) => {
  const image = proof && readImage(proof.upload)
  return change(userId, async (database, currency) => {
    const file = image && { id: randomUUID(), ...image }
    try {
      await database.together(async () => {
        if (file) await library.insertFile(database, userId, file)
        const made = await library.insertPayment(
          database,
          userId,
          randomUUID(),
          draft,
          { source: "you", file: file?.id }
        )
        if (!made) throw gone("name")
      })
    } catch (error) {
      throw library.isTaken(error)
        ? await alreadySaved(database, userId, draft, currency)
        : error
    }
  })
}

export const editPayment = (userId: string, id: string, draft: PaymentDraft) =>
  change(userId, async (database, currency) => {
    try {
      if (!(await library.updatePayment(database, userId, id, draft)))
        throw gone("payment")
    } catch (error) {
      throw library.isTaken(error)
        ? await alreadySaved(database, userId, draft, currency)
        : error
    }
  })

export const removePayment = (userId: string, id: string) =>
  change(userId, async (database) => {
    if (!(await library.removePayment(database, userId, id)))
      throw gone("payment")
    await library.tidyUp(database, userId)
  })

export const restorePayment = (userId: string, id: string) =>
  change(userId, async (database) => {
    try {
      if (!(await library.restorePayment(database, userId, id)))
        throw gone("payment")
    } catch (error) {
      throw library.isTaken(error)
        ? new LearningError(
            "Another payment has the same transaction ID by now.",
            409
          )
        : error
    }
  })

/** The amounts keep their numbers, so the new currency has to have as many digits after the point. */
export async function setCurrency(userId: string, currency: string) {
  await atHome(userId, async (database, before) => {
    if (digitsOf(before) === digitsOf(currency)) return
    const { payees, payments } = await library.readLedger(database, userId)
    if (payees.length || payments.length)
      throw new LearningError(
        `${currency} counts in other steps than ${before}, so the amounts you saved would be wrong. Delete them first.`
      )
  })
  await changeHome(userId, { currency })
  return change(userId, async () => {})
}

export async function useDatabase(userId: string, id: string) {
  await chooseDatabase(userId, id)
  return change(userId, async () => {})
}

/** A screenshot or a voice message of theirs. */
export async function openFile(userId: string, id: string) {
  const file = await atHome(userId, (database) =>
    library.readFile(database, userId, id)
  )
  if (!file) throw gone("file")
  return file
}

/* What Pika suggested in a chat */

/** Does what a card says. Throws when it can't be done, and then nothing of it is. */
export async function apply(
  database: Database,
  userId: string,
  change: Change
): Promise<{ payee: string; payment: string | null }> {
  const pay = async (draft: PaymentDraft, file: string | null) => {
    const made = await library.insertPayment(
      database,
      userId,
      randomUUID(),
      draft,
      { source: "pika", file }
    )
    if (!made) throw gone("name")
    return made
  }
  switch (change.do) {
    case "pay": {
      const { id, payee } = await pay(change.payment, change.file)
      return { payee, payment: id }
    }
    case "add": {
      const payee = await library.insertPayee(
        database,
        userId,
        randomUUID(),
        change.payee
      )
      if (!payee) throw new LearningError(TOO_MANY, 403)
      const payment =
        change.payment &&
        (await pay({ ...change.payment, payee: payee.id }, change.file))
      return { payee: payee.id, payment: payment?.id ?? null }
    }
    case "change": {
      if (
        !(await library.updatePayee(
          database,
          userId,
          change.payee,
          change.draft
        ))
      )
        throw gone("name")
      return { payee: change.payee, payment: null }
    }
    case "fix": {
      const saved = await library.updatePayment(
        database,
        userId,
        change.payment,
        change.draft
      )
      if (!saved) throw gone("payment")
      return { payee: saved.payee, payment: saved.id }
    }
    case "remove": {
      const payment: Payment | null = await library.findPayment(
        database,
        userId,
        change.payment
      )
      if (
        !payment ||
        !(await library.removePayment(database, userId, change.payment))
      )
        throw gone("payment")
      return { payee: payment.payee, payment: payment.id }
    }
  }
}

export const draftOf = (
  change: Change
): Pick<PaymentDraft, "txn" | "google"> =>
  change.do === "pay" || change.do === "add"
    ? (change.payment ?? { txn: "", google: "" })
    : change.do === "fix"
      ? change.draft
      : { txn: "", google: "" }

/** A suggestion as the person changed it. What it is about, and the picture that Pika read, stay as they were. */
function withEdits(change: Change, edited: Change | undefined): Change {
  if (change.do === "pay" && edited?.do === "pay")
    return { ...change, payment: edited.payment }
  if (change.do === "add" && edited?.do === "add")
    return { ...change, payee: edited.payee, payment: edited.payment }
  if (
    (change.do === "change" && edited?.do === "change") ||
    (change.do === "fix" && edited?.do === "fix")
  )
    return { ...change, draft: edited.draft } as Change
  return change
}

/** Everything again, with the message whose card was pressed. */
const pressed = (
  userId: string,
  message: number,
  work: (database: Database, currency: string) => Promise<unknown>
): Promise<{ message: Message; money: Opened }> =>
  atHome(userId, async (database, currency) => {
    await work(database, currency)
    const now = await library.findMessage(database, userId, message)
    if (!now) throw gone("message")
    return {
      message: now,
      money: { ...(await library.readLedger(database, userId)), currency },
    }
  })

/** Does what Pika suggested, as it stands or as the person changed it. Pressing twice does it once. */
export const takeCard = (
  userId: string,
  { message, card, edited }: { message: number; card: number; edited?: Change }
) =>
  pressed(userId, message, async (database, currency) => {
    const offer = (await library.findMessage(database, userId, message))
      ?.cards?.[card]
    if (offer?.kind !== "offer") throw gone("suggestion")
    if (offer.state === "taken") return
    const wanted = withEdits(offer.change, edited)
    try {
      await database.together(async () => {
        const first = await library.settleCard(
          database,
          userId,
          message,
          card,
          "taken",
          "open"
        )
        if (!first) return
        const made = await apply(database, userId, wanted)
        await library.markMade(database, userId, message, card, made)
      })
    } catch (error) {
      throw library.isTaken(error)
        ? await alreadySaved(database, userId, draftOf(wanted), currency)
        : error
    }
  })

export const declineCard = (userId: string, message: number, card: number) =>
  pressed(userId, message, (database) =>
    library.settleCard(database, userId, message, card, "declined")
  )

/* The chats themselves */

/** What a chat opens with. */
const MESSAGES_SHOWN = 200

export const readChats = (userId: string) =>
  atHome(userId, (database) => library.readChats(database, userId))

export const readMessages = (userId: string, chat: string) =>
  atHome(userId, (database) =>
    library.readMessages(database, userId, chat, MESSAGES_SHOWN)
  )

export const renameChat = (userId: string, id: string, title: string) =>
  atHome(userId, async (database) => {
    if (!(await library.renameChat(database, userId, id, title)))
      throw gone("chat")
    return library.readChats(database, userId)
  })

export const removeChat = (userId: string, id: string) =>
  atHome(userId, async (database) => {
    await library.removeChat(database, userId, id)
    return library.readChats(database, userId)
  })
