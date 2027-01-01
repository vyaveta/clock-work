/** Secret Keeper: passwords and private notes that only their owner can read. See documentation/SECRET_KEEPER.md. */

export const KEEPER_PAGE = "/secret-keeper"
export const KEEPER_API = "/api/secret-keeper"

/** Whether an address is the page where secrets are on the screen. Pika is off there, and Sentry looks away. */
export const isKeeperPath = (path: string) =>
  path === KEEPER_PAGE || path.startsWith(`${KEEPER_PAGE}/`)

export const LIMITS = {
  /** Things one person can keep. */
  entries: 2000,
  name: 80,
  username: 200,
  secret: 2000,
  site: 300,
  note: 4000,
  /** One message in the chat. */
  message: 4000,
  /** Characters of one locked entry, as it is sent. */
  locked: 40_000,
  master: 200,
  question: 120,
  answer: 120,
}

/** The shortest master password. It is the one thing between a copy of the database and everything in it. */
export const MASTER_LENGTH = 10
/** The vault locks itself after this long without a touch. */
export const IDLE_MS = 5 * 60_000
/** A password that is shown hides itself again. */
export const SHOWN_MS = 30_000

/** Wrong answers to the three questions before they have to wait. */
export const TRIES = 5
/** Days to wait after each round of wrong answers. The last one is for every round after it. */
export const WAIT_DAYS = [1, 2, 4, 7]

/** Ready-made questions. People can write their own as well. */
export const QUESTIONS = [
  "What is your favourite letter of the alphabet?",
  "What is your favourite fruit?",
  "What is your favourite colour?",
  "What was the name of your first pet?",
  "Which food do you never want to eat again?",
  "What did your family call you as a child?",
  "Which teacher do you remember best?",
  "Where did you go on the best trip of your life?",
  "What was the first film you loved?",
]
