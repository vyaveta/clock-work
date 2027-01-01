/** Calls to the routes behind Money, which work in the person's own database. */
import { localDay } from "@/features/learning/lib/dates"
import type { Choice } from "../lib/sight"
import type { Answered } from "../server/chat"
import type { Opened } from "../server/service"
import type {
  Change,
  Chat,
  Message,
  PayeeDraft,
  PaymentDraft,
  Seen,
} from "../types"

export type { Opened }

/** Something the person can be told as it is. */
export class MoneyProblem extends Error {
  constructor(
    message: string,
    /** The status of the answer. 0: there was none. */
    readonly status: number
  ) {
    super(message)
    this.name = "MoneyProblem"
  }
}

/** The database is not connected any more, so the page has to ask for it. */
export const isLost = (error: unknown) =>
  error instanceof MoneyProblem && error.status === 424

export const zoneHere = () => Intl.DateTimeFormat().resolvedOptions().timeZone
const today = () => localDay()
const timeNow = () => {
  const now = new Date()
  return [now.getHours(), now.getMinutes()]
    .map((part) => String(part).padStart(2, "0"))
    .join(":")
}

async function post<T>(
  body: Record<string, unknown>,
  { path = "", signal }: { path?: string; signal?: AbortSignal } = {}
): Promise<T> {
  const response = await fetch(`/api/campaign/money${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  }).catch((error) => {
    if (signal?.aborted) throw error
    throw new MoneyProblem(
      "I can't reach the server. Check your connection, and try again.",
      0
    )
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result)
    throw new MoneyProblem(
      result?.error ??
        (response.status === 504
          ? "That took too long. Try again."
          : response.status === 413
            ? "That is too large to send."
            : "Something went wrong. Try again."),
      response.status
    )
  return result as T
}

export type Upload = { type: string; data: string }

export const openMoney = (currency: string | null) =>
  post<Opened>({ action: "open", currency, zone: zoneHere() })

export const addPayee = (draft: PayeeDraft) =>
  post<Opened>({ action: "add-payee", draft })
export const editPayee = (id: string, draft: PayeeDraft) =>
  post<Opened>({ action: "edit-payee", id, draft })
export const removePayee = (id: string) =>
  post<Opened>({ action: "remove-payee", id })
export const restorePayee = (id: string) =>
  post<Opened>({ action: "restore-payee", id })

export const addPayment = (draft: PaymentDraft, image: Upload | null) =>
  post<Opened>({ action: "add-payment", today: today(), draft, image })
export const editPayment = (id: string, draft: PaymentDraft) =>
  post<Opened>({ action: "edit-payment", today: today(), id, draft })
export const removePayment = (id: string) =>
  post<Opened>({ action: "remove-payment", id })
export const restorePayment = (id: string) =>
  post<Opened>({ action: "restore-payment", id })

export const setCurrency = (currency: string) =>
  post<Opened>({ action: "currency", currency })
export const changeDatabase = (id: string) =>
  post<Opened>({ action: "database", id })

/** Where a kept screenshot or voice message is. */
export const fileAt = (id: string) => `/api/campaign/money/files/${id}`

/* The chat */

const CHAT = { path: "/chat" }

export type VoiceUpload = Upload & { seconds: number; wave: number[] }

export type Sending = {
  /** Made here, so that a first message that is sent again doesn't make two chats. */
  chat: string
  text: string
  image: Upload | null
  voice: VoiceUpload | null
  choice: Choice | null
}

export const sendMessage = (sent: Sending, signal?: AbortSignal) =>
  post<Answered>(
    { action: "send", today: today(), time: timeNow(), ...sent },
    { ...CHAT, signal }
  )

/** Reads a screenshot for the form. Nothing of it is kept. */
export const readScreenshot = (image: Upload, choice: Choice | null) =>
  post<{ seen: Seen }>({ action: "read", today: today(), image, choice }, CHAT)

export const openChats = () =>
  post<{ chats: Chat[] }>({ action: "chats" }, CHAT)
export const openMessages = (chat: string) =>
  post<{ messages: Message[] }>({ action: "messages", chat }, CHAT)
export const renameChat = (chat: string, title: string) =>
  post<{ chats: Chat[] }>({ action: "rename", chat, title }, CHAT)
export const removeChat = (chat: string) =>
  post<{ chats: Chat[] }>({ action: "remove", chat }, CHAT)

type Pressed = { message: Message; money: Opened }
export const takeCard = (message: number, card: number, edited?: Change) =>
  post<Pressed>({ action: "take", message, card, edited }, CHAT)
export const declineCard = (message: number, card: number) =>
  post<Pressed>({ action: "decline", message, card }, CHAT)
