export type Kind = "password" | "pin" | "wifi" | "secret" | "note"

/** What is kept about one thing, before it is locked. */
export type Entry = {
  kind: Kind
  name: string
  username: string
  /** The password, the PIN or the number itself. Kept to the letter. */
  secret: string
  site: string
  note: string
  /** The ones it had before, the latest first. */
  before: { secret: string; until: string }[]
  /** When it was last changed (ISO). */
  changed: string
}
export type Saved = Entry & { id: string; version: number }

/** Bytes as text (base64url). */
export type Text64 = string

/** Something locked with AES-256-GCM: nobody without the key can read it, or change it without it showing. */
export type Locked = { iv: Text64; data: Text64 }

/** One locked entry, as the database has it. */
export type LockedEntry = Locked & { id: string; version: number }

/** The vault key, locked with something the person knows or has. */
export type MasterLock = Locked & { salt: Text64; rounds: number }
export type QuestionsLock = Locked & { id: string }
export type Locks = {
  master: MasterLock
  recovery: Locked
  questions: QuestionsLock
}

export type Vault = {
  /** Made up when it is set up, and a part of every lock, so nothing can be moved between two vaults. */
  id: string
  locks: Locks
}

/** What the app keeps for the three questions. The person's own database has the lock they open, and not this. */
export type QuestionsSetup = {
  id: string
  salt: Text64
  rounds: number
  questions: string[]
  /** Shows that the answers are right, and doesn't open anything. The server keeps only a hash of it. */
  proof: Text64
  /** The other half of the key, which the server hands out for the right proof only. */
  share: Text64
}
export type QuestionsAsked = Pick<
  QuestionsSetup,
  "id" | "salt" | "rounds" | "questions"
>

/** What happened at the questions since it was last opened with the password. */
export type Attempts = {
  /** When someone last opened it with the answers (ISO). */
  opened: string | null
  /** When someone last gave wrong answers (ISO), and how often. */
  wrong: string | null
  times: number
}

export type Opening = {
  vault: Vault | null
  entries: LockedEntry[]
  attempts: Attempts | null
}
