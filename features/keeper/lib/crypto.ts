/**
 * The locks of Secret Keeper. All of this runs in the browser, with what the browser brings along (Web Crypto), so the
 * server and the database only ever get what is locked. Explained in documentation/SECRET_KEEPER.md.
 *
 * - One random vault key locks every entry.
 * - That key is kept three times, each time locked with something else: the master password, the recovery key, and the
 *   three answers together with a half that only the server has.
 */
import { LIMITS } from "../options"
import type {
  Entry,
  Locked,
  LockedEntry,
  MasterLock,
  QuestionsAsked,
  QuestionsLock,
  QuestionsSetup,
  Saved,
  Text64,
  Vault,
} from "../types"
import { readEntry } from "./entry"

type Bytes = Uint8Array<ArrayBuffer>

/** How often a password is hashed (PBKDF2, SHA-256), so each guess costs a thief time. OWASP's number. */
export const ROUNDS = 600_000
/** A lock that says more than this was tampered with, and would freeze the page. */
const MOST_ROUNDS = 5_000_000

const encoder = new TextEncoder()
const utf8 = (text: string): Bytes => new Uint8Array(encoder.encode(text))

export const randomBytes = (count: number): Bytes =>
  crypto.getRandomValues(new Uint8Array(count))

export function toText(bytes: Uint8Array): Text64 {
  let binary = ""
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}
export const toBytes = (text: Text64): Bytes =>
  Uint8Array.from(
    atob(text.replace(/-/g, "+").replace(/_/g, "/")),
    (character) => character.charCodeAt(0)
  )

export const newId = () => toText(randomBytes(16))

/* Locking and unlocking. */

const aesKey = (raw: Bytes) =>
  crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"])

/** `about` isn't secret. It is a part of the lock, so what is locked for one place can't be put in another. */
async function lock(
  key: CryptoKey,
  content: Bytes,
  about: string
): Promise<Locked> {
  const iv = randomBytes(12)
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: utf8(about) },
    key,
    content
  )
  return { iv: toText(iv), data: toText(new Uint8Array(data)) }
}

/** Null when the key is not the right one, or what is locked was changed. */
async function unlock(
  key: CryptoKey,
  { iv, data }: Locked,
  about: string
): Promise<Bytes | null> {
  try {
    return new Uint8Array(
      await crypto.subtle.decrypt(
        {
          name: "AES-GCM",
          iv: toBytes(iv),
          additionalData: utf8(about),
        },
        key,
        toBytes(data)
      )
    )
  } catch {
    return null
  }
}

/* Making keys. */

/** Slow on purpose: for what people can remember, which can be guessed. */
async function stretch(secret: string, salt: Bytes, rounds: number) {
  if (!Number.isInteger(rounds) || rounds < ROUNDS || rounds > MOST_ROUNDS)
    throw new Error("This lock was changed by someone else.")
  const material = await crypto.subtle.importKey(
    "raw",
    utf8(secret),
    "PBKDF2",
    false,
    ["deriveBits"]
  )
  return new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: "PBKDF2", hash: "SHA-256", salt, iterations: rounds },
      material,
      256
    )
  )
}

/** Fast: for what is random already. `purpose` gives a different key for each use of the same secret. */
async function derive(secret: Bytes, purpose: string): Promise<Bytes> {
  const material = await crypto.subtle.importKey("raw", secret, "HKDF", false, [
    "deriveBits",
  ])
  return new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: new Uint8Array(32),
        info: utf8(`secret-keeper:1:${purpose}`),
      },
      material,
      256
    )
  )
}

/* The vault key, and the three ways to it. */

/** The raw vault key. It is only held while a lock is made or opened. */
export type RawKey = Bytes

const aboutLock = (vault: string, which: string) =>
  `secret-keeper:1:${vault}:lock:${which}`

/** The same password, however the keyboard made its letters. */
const masterText = (password: string) => password.normalize("NFKC")

export async function lockWithMaster(
  raw: RawKey,
  vault: string,
  password: string
): Promise<MasterLock> {
  const salt = randomBytes(16)
  const key = await aesKey(await stretch(masterText(password), salt, ROUNDS))
  return {
    ...(await lock(key, raw, aboutLock(vault, "master"))),
    salt: toText(salt),
    rounds: ROUNDS,
  }
}

export async function openWithMaster(
  { id, locks: { master } }: Vault,
  password: string
): Promise<RawKey | null> {
  const key = await aesKey(
    await stretch(masterText(password), toBytes(master.salt), master.rounds)
  )
  return unlock(key, master, aboutLock(id, "master"))
}

/** Without I, L, O and U, which are read or typed wrong too easily. */
const LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"

/** 160 random bits as eight groups of four: nobody guesses that, so it needs no stretching. */
export const newRecoveryKey = () =>
  Array.from(randomBytes(32), (byte) => LETTERS[byte % 32])
    .join("")
    .replace(/(.{4})(?=.)/g, "$1-")

/** As it was made, however it was typed. Null when it can't be one. */
export function readRecoveryKey(typed: string): string | null {
  const plain = typed
    .toUpperCase()
    .replace(/[\s-]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1")
  return plain.length === 32 &&
    [...plain].every((letter) => LETTERS.includes(letter))
    ? plain
    : null
}

const recoveryKey = async (plain: string) =>
  aesKey(await derive(utf8(plain), "recovery"))

export async function lockWithRecovery(
  raw: RawKey,
  vault: string,
  recovery: string
): Promise<Locked> {
  const plain = readRecoveryKey(recovery)
  if (!plain) throw new Error("That is not a recovery key.")
  return lock(await recoveryKey(plain), raw, aboutLock(vault, "recovery"))
}

export async function openWithRecovery(
  { id, locks }: Vault,
  typed: string
): Promise<RawKey | null> {
  const plain = readRecoveryKey(typed)
  if (!plain) return null
  return unlock(
    await recoveryKey(plain),
    locks.recovery,
    aboutLock(id, "recovery")
  )
}

/**
 * "  Mango! " is "mango". Only letters, their marks and numbers count, so that capitals, spaces and full stops can't
 * keep someone out. An answer of other signs alone stays as it is.
 */
export function plainAnswer(answer: string): string {
  const tidy = answer.normalize("NFKC").toLowerCase().trim()
  return tidy.replace(/[^\p{L}\p{M}\p{N}]/gu, "") || tidy
}

/** With their lengths, so "ab" and "c" are not "a" and "bc". */
const answersText = (answers: string[]) =>
  JSON.stringify(answers.map(plainAnswer))

/**
 * Simple answers can be guessed in seconds by a computer, however slowly they are hashed. So they make only half of a
 * key. The other half is random and stays on the server, which hands it out for the right `proof`, a few tries a day.
 */
async function halvesOf(answers: string[], salt: Bytes, rounds: number) {
  const stretched = await stretch(answersText(answers), salt, rounds)
  return {
    proof: toText(await derive(stretched, "questions:proof")),
    half: await derive(stretched, "questions:half"),
  }
}

async function questionsKey(half: Bytes, share: Bytes) {
  const both = new Uint8Array(half.length + share.length)
  both.set(half)
  both.set(share, half.length)
  return aesKey(await derive(both, "questions:key"))
}

export async function lockWithQuestions(
  raw: RawKey,
  vault: string,
  questions: string[],
  answers: string[]
): Promise<{ lock: QuestionsLock; setup: QuestionsSetup }> {
  const id = newId()
  const salt = randomBytes(16)
  const share = randomBytes(32)
  const { proof, half } = await halvesOf(answers, salt, ROUNDS)
  const key = await questionsKey(half, share)
  return {
    lock: {
      ...(await lock(key, raw, aboutLock(vault, `questions:${id}`))),
      id,
    },
    setup: {
      id,
      salt: toText(salt),
      rounds: ROUNDS,
      questions,
      proof,
      share: toText(share),
    },
  }
}

/** `ask` gives the proof to the server and gets its half, or throws what the server said. */
export async function openWithQuestions(
  { id, locks: { questions } }: Vault,
  asked: QuestionsAsked,
  answers: string[],
  ask: (proof: Text64) => Promise<Text64>
): Promise<RawKey | null> {
  const { proof, half } = await halvesOf(
    answers,
    toBytes(asked.salt),
    asked.rounds
  )
  const key = await questionsKey(half, toBytes(await ask(proof)))
  return unlock(key, questions, aboutLock(id, `questions:${questions.id}`))
}

/** Shows the server that the vault was opened, for changing its locks. It says nothing about the key. */
export const proofOfKey = async (raw: RawKey) =>
  toText(await derive(raw, "opened"))

/** What the page holds on to while the vault is open. The browser doesn't let even this page read it back. */
export type OpenKey = { vault: string; key: CryptoKey }
export const openKey = async (
  raw: RawKey,
  vault: string
): Promise<OpenKey> => ({ vault, key: await aesKey(raw) })

/** A new vault, with all its locks. */
export async function newVault({
  password,
  recovery,
  questions,
  answers,
}: {
  password: string
  recovery: string
  questions: string[]
  answers: string[]
}) {
  const raw: RawKey = randomBytes(32)
  const id = newId()
  const [master, recoveryLock, asked, opened] = await Promise.all([
    lockWithMaster(raw, id, password),
    lockWithRecovery(raw, id, recovery),
    lockWithQuestions(raw, id, questions, answers),
    proofOfKey(raw),
  ])
  const vault: Vault = {
    id,
    locks: { master, recovery: recoveryLock, questions: asked.lock },
  }
  return { raw, vault, setup: asked.setup, opened }
}

/* Entries. */

const aboutEntry = (vault: string, id: string, version: number) =>
  `secret-keeper:1:${vault}:entry:${id}:${version}`

/** Spaces up to the next multiple of this, so the length of a locked entry doesn't tell the length of a password. */
const STEP = 256

export async function lockEntry(
  { vault, key }: OpenKey,
  entry: Entry,
  id: string,
  version: number
): Promise<LockedEntry> {
  const content = utf8(JSON.stringify(entry))
  const padded = new Uint8Array(Math.ceil(content.length / STEP) * STEP)
  padded.fill(32)
  padded.set(content)
  const locked = await lock(key, padded, aboutEntry(vault, id, version))
  if (locked.data.length > LIMITS.locked)
    throw new Error("That is too much for one entry. Shorten the note.")
  return { ...locked, id, version }
}

/** Null for one that was changed from outside, or belongs to another vault. */
export async function unlockEntry(
  { vault, key }: OpenKey,
  locked: LockedEntry
): Promise<Saved | null> {
  const { id, version } = locked
  const content = await unlock(key, locked, aboutEntry(vault, id, version))
  if (!content) return null
  const entry = readEntry(new TextDecoder().decode(content))
  return entry && { ...entry, id, version }
}

/* A password made up here. */

/** No letters that look alike. */
const SETS = [
  "abcdefghijkmnpqrstuvwxyz",
  "ABCDEFGHJKLMNPQRSTUVWXYZ",
  "23456789",
  "!@#$%*-_+?",
]

/** An even choice: what is left over at the end of the range is thrown away. */
function below(count: number) {
  const most = 256 - (256 % count)
  for (;;) {
    const [byte] = randomBytes(1)
    if (byte < most) return byte % count
  }
}
const oneOf = (letters: string) => letters[below(letters.length)]

/** A strong password with something from every set. */
export function makePassword(length = 20) {
  const all = SETS.join("")
  const letters = [
    ...SETS.map(oneOf),
    ...Array.from({ length: length - SETS.length }, () => oneOf(all)),
  ]
  for (let at = letters.length - 1; at > 0; at--) {
    const other = below(at + 1)
    ;[letters[at], letters[other]] = [letters[other], letters[at]]
  }
  return letters.join("")
}
