/** Money's pages, limits and choices. Pure: the browser and the server both use it. */

export const MONEY_PAGE = "/campaigns/money"
export const CHAT_PAGE = "/campaigns/money/chat"
export const API_PAGE = "/admin/api"

/** Somebody's money is on the screen, or in the request. None of it goes into an error report. */
export const isMoneyPath = (path: string) =>
  path === MONEY_PAGE || path.startsWith(`${MONEY_PAGE}/`)
export const MONEY_APIS = ["/api/campaign/money", "/api/v1/money"]

export const LIMITS = {
  payees: 200,
  /** Payments that are read for the page. Older ones stay in the database. */
  payments: 5000,
  name: 60,
  note: 500,
  reference: 60,
  paidTo: 120,
  /** In the smallest unit, like paise: ten billion rupees. Far below where JavaScript stops counting exactly. */
  amount: 1_000_000_000_000,
  rates: 60,
  chats: 200,
  message: 2000,
  title: 60,
  /** What is kept of a file, in bytes. A request can't be larger than 4.5 MB, and base64 takes a third more. */
  image: 1_400_000,
  voice: 900_000,
  /** The longest voice message, in seconds. Groq and Gemini are sent the sound as WAV, which is large. */
  seconds: 110,
} as const

/** Deleted entries are kept this long, so they can be undone and another app hears that they are gone. */
export const DELETED_KEPT_DAYS = 30

export type PayeeKind = "total" | "monthly" | "open"

export const KINDS: Record<
  PayeeKind,
  { label: string; about: string; example: string }
> = {
  total: {
    label: "A fixed amount",
    about: "One amount that you pay off in parts",
    example: "Dentist, a loan, a course",
  },
  monthly: {
    label: "Every month",
    about: "The same bill again each month",
    example: "House rent, school fees, a maid",
  },
  open: {
    label: "Now and then",
    about: "No amount to reach, only a history",
    example: "Groceries, a mechanic, a friend",
  },
}
export const KIND_IDS = Object.keys(KINDS) as [PayeeKind, ...PayeeKind[]]

/** Suggested ways to pay. Any other can be typed. */
export const METHODS = [
  "Google Pay",
  "PhonePe",
  "Paytm",
  "Other UPI",
  "Bank transfer",
  "Card",
  "Cash",
]

/** Offered first. Any other currency of the browser's list can be chosen too. */
export const COMMON_CURRENCIES = [
  "INR",
  "USD",
  "EUR",
  "GBP",
  "AED",
  "SAR",
  "SGD",
  "AUD",
  "CAD",
]
export const DEFAULT_CURRENCY = "INR"
