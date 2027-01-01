import { IDLE_MS, SHOWN_MS, TRIES, WAIT_DAYS } from "@/features/keeper/options"
import { ROUNDS } from "@/features/keeper/lib/crypto"
import { Diagram, Legend, Sequence } from "./diagram"
import { Code, Guide, Part, Reasons, Table } from "./parts"

/**
 * Secret Keeper, drawn out: how it works, why it was built this way, and the catches. What is said here is what the
 * code in features/keeper does, so a change there has to be made here (and in documentation/SECRET_KEEPER.md) as well.
 */

const PARTS = [
  ["big-picture", "The big picture"],
  ["no-ai", "Why there is no AI in it"],
  ["three-locks", "One key, three locks"],
  ["setting-up", "Setting up a vault"],
  ["opening", "Opening it again"],
  ["questions", "The three questions"],
  ["tries", "Counting wrong answers"],
  ["saving", "Saving a password"],
  ["reading", "Understanding a sentence"],
  ["asking", "Finding the right one"],
  ["pika", "Closing the Pika leak"],
  ["sentry", "Closing the Sentry leak"],
  ["thief", "What a thief gets"],
  ["catches", "What it can't protect against"],
  ["interview", "Questions an interviewer may ask"],
  ["code", "Where it is in the code"],
] as const
const titleOf = (id: (typeof PARTS)[number][0]) => ({
  id,
  title: PARTS.find(([one]) => one === id)![1],
})

const YOU = { name: "You", about: "typing" }
const PAGE = { name: "This page", about: "in your browser" }
const SERVER = { name: "Clock Work", about: "the server" }
const POSTGRES = { name: "Your Postgres", about: "you own it" }
const MONGO = { name: "App's MongoDB", about: "Clock Work owns it" }

const rounds = ROUNDS.toLocaleString("en")
const idle = IDLE_MS / 60_000
const shown = SHOWN_MS / 1000

export function KeeperGuide() {
  return (
    <Guide parts={PARTS}>
      <Part
        {...titleOf("big-picture")}
        lead="You type a password in a normal sentence, and ask for it later in another. It is locked on your own device first. Everything after that, the server and your database included, only ever carries something it can't read."
      >
        <Legend />
        <Diagram
          label="Where a password goes"
          width={860}
          height={250}
          caption="The line between readable and locked runs through your browser, and not through the server."
          boxes={[
            {
              id: "you",
              x: 0,
              y: 0,
              w: 180,
              h: 84,
              title: "You type",
              text: "“my password for go Bibo is xyz333”",
              tone: "readable",
            },
            {
              id: "read",
              x: 230,
              y: 0,
              w: 180,
              h: 84,
              title: "The page reads it",
              text: "Goibibo, xyz333. No AI",
              tone: "readable",
            },
            {
              id: "lock",
              x: 460,
              y: 0,
              w: 180,
              h: 84,
              title: "The page locks it",
              text: "AES-256-GCM, with the vault key",
              tone: "locked",
            },
            {
              id: "server",
              x: 460,
              y: 160,
              w: 180,
              h: 84,
              title: "The server carries it",
              text: "Checks who you are, and the shape",
              tone: "locked",
            },
            {
              id: "pg",
              x: 690,
              y: 160,
              w: 170,
              h: 84,
              title: "Your Postgres",
              text: "Keeps it, and can't read it",
              tone: "locked",
            },
            {
              id: "pika",
              x: 0,
              y: 160,
              w: 180,
              h: 84,
              title: "Pika",
              text: "Off: it can use an online AI",
              tone: "stop",
            },
            {
              id: "sentry",
              x: 230,
              y: 160,
              w: 180,
              h: 84,
              title: "Sentry",
              text: "Looks away on this page",
              tone: "stop",
            },
          ]}
          arrows={[
            { from: "you", to: "read", sides: ["right", "left"] },
            { from: "read", to: "lock", sides: ["right", "left"] },
            { from: "lock", to: "server", label: "HTTPS" },
            { from: "server", to: "pg", sides: ["right", "left"] },
            { from: "you", to: "pika", dashed: true },
            { from: "read", to: "sentry", dashed: true },
          ]}
        />
        <Reasons
          why="Other secrets in Clock Work, such as API keys, are locked by the server, because workflows have to use them while you sleep. Nobody but you ever needs these, so the server shouldn't be able to read them."
          way="What the server never had can't be stolen from it, logged by it, or asked from it. That is called zero-knowledge, or end-to-end encryption."
          catch="Nobody can reset a forgotten master password. That is why there are two more ways in, and why the page says so before you start."
        />
      </Part>

      <Part
        {...titleOf("no-ai")}
        lead="The first idea was a vector database with an AI on top (RAG). It is the right tool for long documents, and the wrong one for passwords."
      >
        <Diagram
          label="RAG compared with what was built"
          width={860}
          height={300}
          caption="Above: how RAG would do it. Below: what was built."
          boxes={[
            {
              id: "a1",
              x: 0,
              y: 20,
              w: 180,
              h: 84,
              title: "The sentence",
              text: "With the password in it",
              tone: "readable",
            },
            {
              id: "a2",
              x: 227,
              y: 20,
              w: 180,
              h: 84,
              title: "Embedding",
              text: "Numbers made from readable text",
              tone: "readable",
            },
            {
              id: "a3",
              x: 454,
              y: 20,
              w: 180,
              h: 84,
              title: "Vector database",
              text: "Has to keep the text as well",
              tone: "readable",
            },
            {
              id: "a4",
              x: 680,
              y: 20,
              w: 180,
              h: 84,
              title: "A language model",
              text: "Reads it to write the answer",
              tone: "readable",
            },
            {
              id: "b1",
              x: 0,
              y: 180,
              w: 180,
              h: 84,
              title: "The sentence",
              text: "Read by rules, on the page",
              tone: "readable",
            },
            {
              id: "b2",
              x: 227,
              y: 180,
              w: 180,
              h: 84,
              title: "One locked entry",
              text: "Name, password and note together",
              tone: "locked",
            },
            {
              id: "b3",
              x: 454,
              y: 180,
              w: 180,
              h: 84,
              title: "A normal table",
              text: "An id, and what is locked",
              tone: "locked",
            },
            {
              id: "b4",
              x: 680,
              y: 180,
              w: 180,
              h: 84,
              title: "Search on the page",
              text: "Shows it letter for letter",
              tone: "readable",
            },
          ]}
          arrows={[
            { from: "a1", to: "a2", sides: ["right", "left"] },
            { from: "a2", to: "a3", sides: ["right", "left"] },
            { from: "a3", to: "a4", sides: ["right", "left"] },
            { from: "b1", to: "b2", sides: ["right", "left"] },
            { from: "b2", to: "b3", sides: ["right", "left"] },
            { from: "b3", to: "b4", sides: ["right", "left"] },
          ]}
        />
        <Table
          label="RAG compared with rules"
          head={["", "RAG", "What was built"]}
          rows={[
            [
              "Who can read it",
              "The database, and the service that runs the model",
              "Only the open page",
            ],
            [
              "The answer",
              "Is written by a model, which can change a letter",
              "Is the entry itself, exactly as it was saved",
            ],
            [
              "Finding it",
              "By meaning, which a few hundred names don't need",
              "By name, with typos, in an instant",
            ],
            ["Cost", "A model and an embedding for each message", "Nothing"],
            [
              "Odd sentences",
              "Understands most of them",
              "Misses some, and then says so",
            ],
          ]}
        />
        <Reasons
          why="A search by meaning needs numbers that are made from the readable text, and research has shown that much of a text can be worked out again from those numbers."
          way="The sentences are short and alike, so rules are enough. Nothing is saved before you have looked at what was understood, which makes a mistake harmless."
          catch="“The site I book buses on” finds nothing unless those words are in the name or the note. A small model inside the browser could help with that later, by only ever picking an entry."
        />
      </Part>

      <Part
        {...titleOf("three-locks")}
        lead="Your passwords are not locked with your master password. They are locked with one random key, and that key is put away three times, each time behind another lock."
      >
        <Diagram
          label="The vault key and its three locks"
          width={860}
          height={500}
          caption="Any one of the three rows at the top is enough to get the vault key."
          boxes={[
            {
              id: "m",
              x: 0,
              y: 0,
              w: 250,
              h: 76,
              title: "Master password",
              text: "You remember it",
              tone: "readable",
            },
            {
              id: "r",
              x: 305,
              y: 0,
              w: 250,
              h: 76,
              title: "Recovery key",
              text: "160 random bits, on paper",
              tone: "readable",
            },
            {
              id: "q",
              x: 610,
              y: 0,
              w: 250,
              h: 76,
              title: "Three answers",
              text: "Plus 32 random bytes from the server",
              tone: "readable",
            },
            {
              id: "m2",
              x: 0,
              y: 125,
              w: 250,
              h: 76,
              title: "PBKDF2",
              text: `SHA-256, ${rounds} rounds, own salt`,
            },
            {
              id: "r2",
              x: 305,
              y: 125,
              w: 250,
              h: 76,
              title: "HKDF",
              text: "Fast, as it is random already",
            },
            {
              id: "q2",
              x: 610,
              y: 125,
              w: 250,
              h: 76,
              title: "PBKDF2, then HKDF",
              text: "With both halves together",
            },
            {
              id: "k",
              x: 305,
              y: 265,
              w: 250,
              h: 84,
              title: "The vault key",
              text: "256 random bits, made once. Kept three times, locked each time",
              tone: "locked",
            },
            {
              id: "e1",
              x: 0,
              y: 410,
              w: 250,
              h: 76,
              title: "Goibibo",
              text: "Own random IV, version 3",
              tone: "locked",
            },
            {
              id: "e2",
              x: 305,
              y: 410,
              w: 250,
              h: 76,
              title: "Gmail",
              text: "Own random IV, version 1",
              tone: "locked",
            },
            {
              id: "e3",
              x: 610,
              y: 410,
              w: 250,
              h: 76,
              title: "Where the spare key is",
              text: "Own random IV, version 1",
              tone: "locked",
            },
          ]}
          arrows={[
            { from: "m", to: "m2" },
            { from: "r", to: "r2" },
            { from: "q", to: "q2" },
            { from: "m2", to: "k" },
            { from: "r2", to: "k" },
            { from: "q2", to: "k" },
            { from: "k", to: "e1" },
            { from: "k", to: "e2" },
            { from: "k", to: "e3" },
          ]}
        />
        <Reasons
          why="With a key in between, a new master password means one small lock to change. Without it, every entry would have to be opened and locked again, and a lost connection halfway would leave a mess."
          way="A password can be guessed, so it goes through a slow hash: every guess costs a thief as much time as it costs you once. 160 random bits can't be guessed, so a slow hash would only make you wait."
          catch="PBKDF2 is easier on graphics cards than Argon2id, the better choice today. Browsers don't have Argon2id, and a download inside the most sensitive page of the app is a risk of its own. The long master password makes up for it."
        />
      </Part>

      <Part
        {...titleOf("setting-up")}
        lead="Three short steps. Nothing leaves the page before the last button."
      >
        <Sequence
          label="Setting up a vault, step by step"
          caption="The server gets its half first. If the connection is lost in between, there is a half without a vault, which harms nobody, and not a vault with questions that can't be answered."
          lanes={[YOU, PAGE, SERVER, MONGO, POSTGRES]}
          steps={[
            {
              from: 0,
              to: 1,
              says: "Master password, twice",
              tone: "readable",
            },
            {
              from: 0,
              to: 1,
              says: "Three questions, three answers",
              tone: "readable",
            },
            {
              from: 1,
              to: 0,
              says: "Recovery key, once",
              detail: "Copy it or save it as a file",
              tone: "readable",
            },
            { at: 1, does: "Makes the vault key", detail: "32 random bytes" },
            {
              at: 1,
              does: "Locks it three times",
              detail: "And makes the server's half at random",
              tone: "locked",
            },
            {
              from: 1,
              to: 2,
              says: "Three locks, the half, the proof",
              detail: "No password, no answers, no vault key",
              tone: "locked",
            },
            {
              from: 2,
              to: 3,
              says: "The half and the questions",
              detail: "Encrypted. Of the proof, only a hash",
              tone: "locked",
            },
            {
              from: 2,
              to: 4,
              says: "The three locks",
              detail: "Only where there is no vault yet",
              tone: "locked",
            },
            {
              at: 1,
              does: "Forgets the raw key",
              detail: "And keeps one that can't be read back",
            },
          ]}
        />
        <Reasons
          why="The recovery key is there for the day when both the password and the answers are gone. It is the only one of the three that is both strong and needs no memory."
          way="It has no I, L, O and U, as those are read wrong, and typing them by mistake still works. You have to tick that it is somewhere safe, because most people click past such a step."
          catch="On the way, the server sees its own half and the proof. They don't open anything without your database, where the lock is."
        />
      </Part>

      <Part
        {...titleOf("opening")}
        lead="The server can't check your master password, because it never had it. The page simply tries it: a wrong password doesn't open the lock."
      >
        <Sequence
          label="Opening the vault with the master password"
          lanes={[YOU, PAGE, SERVER, POSTGRES]}
          steps={[
            {
              from: 1,
              to: 2,
              says: "Open the page",
              detail: "With your normal sign-in",
            },
            { from: 2, to: 3, says: "Read the vault" },
            {
              from: 3,
              to: 1,
              says: "Locks and entries, all locked",
              tone: "locked",
            },
            { from: 0, to: 1, says: "Master password", tone: "readable" },
            { at: 1, does: "Hashes it slowly", detail: `${rounds} rounds` },
            {
              at: 1,
              does: "Opens the lock, and every entry",
              detail: "A wrong password fails right here",
              tone: "readable",
            },
          ]}
        />
        <Diagram
          label="When the vault locks again"
          width={860}
          height={250}
          boxes={[
            {
              id: "open",
              x: 0,
              y: 83,
              w: 200,
              h: 84,
              title: "Open",
              text: "Only in the memory of this page",
              tone: "readable",
            },
            {
              id: "idle",
              x: 300,
              y: 0,
              w: 260,
              h: 66,
              title: `${idle} minutes without a touch`,
              text: "By the clock, also in the background",
            },
            {
              id: "leave",
              x: 300,
              y: 92,
              w: 260,
              h: 66,
              title: "You leave or reload the page",
              text: "Nothing is kept in the browser",
            },
            {
              id: "say",
              x: 300,
              y: 184,
              w: 260,
              h: 66,
              title: "You press Lock, or type “lock”",
              text: "The conversation is gone too",
            },
            {
              id: "locked",
              x: 660,
              y: 83,
              w: 200,
              h: 84,
              title: "Locked",
              text: "The master password is needed",
              tone: "locked",
            },
          ]}
          arrows={[
            { from: "open", to: "idle", sides: ["right", "left"] },
            { from: "open", to: "leave", sides: ["right", "left"] },
            { from: "open", to: "say", sides: ["right", "left"] },
            { from: "idle", to: "locked", sides: ["right", "left"] },
            { from: "leave", to: "locked", sides: ["right", "left"] },
            { from: "say", to: "locked", sides: ["right", "left"] },
          ]}
        />
        <Reasons
          why="Most passwords are not stolen by breaking a code. Somebody sits down at a computer that was left open."
          way={`The time is measured by the clock, because browsers slow down the timers of a page in the background. Waking the computer after ${idle} minutes locks it as well. A password that is shown hides after ${shown} seconds.`}
          catch="Typing the master password every time is work, and there is no fingerprint or face unlock yet."
        />
      </Part>

      <Part
        {...titleOf("questions")}
        lead="This is the most interesting part. Simple questions are easy to remember, and just as easy to guess. So the answers alone must never be enough."
      >
        <Diagram
          label="How fast simple answers can be guessed"
          width={860}
          height={280}
          caption="One guess takes about 64 ms on the laptop this was built on. 26 letters × 50 fruits × 12 colours are 15,600 guesses, which is about 17 minutes."
          boxes={[
            {
              id: "a",
              x: 0,
              y: 20,
              w: 230,
              h: 84,
              title: "With the answers alone",
              text: "A thief has a copy of your database",
              tone: "readable",
            },
            {
              id: "b",
              x: 315,
              y: 20,
              w: 230,
              h: 84,
              title: "Tries all 15,600",
              text: "About 17 minutes, and nobody notices",
            },
            {
              id: "c",
              x: 630,
              y: 20,
              w: 230,
              h: 84,
              title: "The vault is open",
              tone: "readable",
            },
            {
              id: "d",
              x: 0,
              y: 170,
              w: 230,
              h: 84,
              title: "With a half on the server",
              text: "The same thief, the same copy",
              tone: "locked",
            },
            {
              id: "e",
              x: 315,
              y: 170,
              w: 230,
              h: 84,
              title: "A half of 256 bits is missing",
              text: "Right answers look like wrong ones",
              tone: "stop",
            },
            {
              id: "f",
              x: 630,
              y: 170,
              w: 230,
              h: 84,
              title: "Has to ask the server",
              text: `Signed in as you, ${TRIES} tries`,
              tone: "stop",
            },
          ]}
          arrows={[
            { from: "a", to: "b", sides: ["right", "left"] },
            { from: "b", to: "c", sides: ["right", "left"] },
            { from: "d", to: "e", sides: ["right", "left"] },
            { from: "e", to: "f", sides: ["right", "left"] },
          ]}
        />
        <Sequence
          label="Opening the vault with the three questions"
          lanes={[YOU, PAGE, SERVER, MONGO]}
          steps={[
            { from: 1, to: 2, says: "What are the questions?" },
            {
              from: 2,
              to: 1,
              says: "Questions, salt, tries left",
              detail: "Or how long there is to wait",
            },
            {
              from: 0,
              to: 1,
              says: "“M”, “ mango!”, “Blue”",
              tone: "readable",
            },
            {
              at: 1,
              does: "Tidies them",
              detail: "m, mango, blue",
              tone: "readable",
            },
            {
              at: 1,
              does: "Hashes all three together",
              detail: `PBKDF2, ${rounds} rounds`,
            },
            {
              at: 1,
              does: "Makes two things of it",
              detail: "A proof, and your half of the key",
            },
            {
              from: 1,
              to: 2,
              says: "Only the proof",
              detail: "It says nothing about your half",
            },
            {
              from: 2,
              to: 3,
              says: "Writes one try down",
              detail: "Before looking at the proof",
            },
            {
              at: 2,
              does: "Compares the hashes",
              detail: "In the same time, right or wrong",
            },
            {
              from: 2,
              to: 1,
              says: "The server's half",
              detail: "Only for the right proof",
            },
            {
              at: 1,
              does: "Both halves open the lock",
              detail: "Then you choose a new master password",
              tone: "readable",
            },
            {
              from: 2,
              to: 0,
              says: "A push message to your devices",
              detail: "“Opened with your three questions”",
            },
          ]}
        />
        <Reasons
          why="A way back in has to be easy to use. But an easy one that works offline would have made the master password pointless, as a thief always takes the weakest door."
          way="The lock is in your database and the missing half is in the app's. One stolen database is worth nothing, and the server can count tries, which a file on a thief's computer can't. All three answers are hashed as one, so nobody learns which of them was wrong."
          catch="Whoever has both databases can still guess. That is the person who runs Clock Work, or a thief who got into everything. Someone who knows you well may also simply know your answers, so pick ones that others don't know."
        />
      </Part>

      <Part
        {...titleOf("tries")}
        lead={`${TRIES} wrong tries, then a wait of ${WAIT_DAYS.slice(0, -1).join(", ")} and ${WAIT_DAYS.at(-1)} days. The order of the steps matters here.`}
      >
        <Diagram
          label="What happens with each try"
          width={860}
          height={500}
          boxes={[
            {
              id: "in",
              x: 310,
              y: 0,
              w: 240,
              h: 64,
              title: "A proof arrives",
            },
            {
              id: "wait",
              x: 310,
              y: 112,
              w: 240,
              h: 64,
              title: "Still waiting from before?",
              asks: true,
            },
            {
              id: "no",
              x: 640,
              y: 112,
              w: 220,
              h: 64,
              title: "Refused",
              text: "The proof isn't even looked at",
              tone: "stop",
            },
            {
              id: "take",
              x: 310,
              y: 224,
              w: 240,
              h: 76,
              title: "Write a try down",
              text: "Only if the count is still the one that was read",
            },
            {
              id: "again",
              x: 0,
              y: 224,
              w: 220,
              h: 76,
              title: "Someone was faster",
              text: "Read the count again",
            },
            {
              id: "ok",
              x: 310,
              y: 348,
              w: 240,
              h: 64,
              title: "Is the proof right?",
              asks: true,
            },
            {
              id: "wrong",
              x: 640,
              y: 340,
              w: 220,
              h: 80,
              title: "Wrong",
              text: "The fifth one starts the wait",
              tone: "stop",
            },
            {
              id: "right",
              x: 310,
              y: 450,
              w: 240,
              h: 50,
              title: "Count back to 0, send the half",
            },
          ]}
          arrows={[
            { from: "in", to: "wait" },
            {
              from: "wait",
              to: "no",
              sides: ["right", "left"],
              label: "Yes",
            },
            { from: "wait", to: "take", label: "No" },
            {
              from: "take",
              to: "again",
              sides: ["left", "right"],
              label: "Changed",
            },
            { from: "again", to: "wait", sides: ["top", "left"] },
            { from: "take", to: "ok" },
            {
              from: "ok",
              to: "wrong",
              sides: ["right", "left"],
              label: "No",
            },
            { from: "ok", to: "right", label: "Yes" },
          ]}
        />
        <Reasons
          why="If the proof were checked first and counted afterwards, a hundred requests at the same moment would all be checked before the first one is counted. That is a race condition, and a classic way around such limits."
          way="The update only works while the count is still what was just read (compare and swap), so two requests can never use the same try. It needs no lock on the database."
          catch="Someone signed in as you could use the tries up on purpose, and keep the questions closed for days. Your master password and your recovery key work all the time, so you are never locked out by that."
        />
      </Part>

      <Part
        {...titleOf("saving")}
        lead="From a sentence to a row in your database. Nothing is saved without a press on Save."
      >
        <Sequence
          label="Saving a password"
          lanes={[YOU, PAGE, SERVER, POSTGRES]}
          steps={[
            {
              from: 0,
              to: 1,
              says: "“my password for go Bibo is xyz333”",
              tone: "readable",
            },
            {
              at: 1,
              does: "Understands it",
              detail: "Name: Goibibo. Password: xyz333",
              tone: "readable",
            },
            {
              from: 1,
              to: 0,
              says: "“Is this right?”",
              detail: "You wrote “go Bibo”. Use that instead?",
              tone: "readable",
            },
            { from: 0, to: 1, says: "Save" },
            {
              at: 1,
              does: "Fills it up with spaces",
              detail: "To the next 256 bytes",
            },
            {
              at: 1,
              does: "Locks it",
              detail: "For this vault, this entry, version 1",
              tone: "locked",
            },
            {
              from: 1,
              to: 2,
              says: "id, version, IV, locked data",
              tone: "locked",
            },
            {
              at: 2,
              does: "Checks the shape",
              detail: "Errors never repeat what was sent",
            },
            {
              from: 2,
              to: 3,
              says: "Insert, or update if the version fits",
              tone: "locked",
            },
          ]}
        />
        <Diagram
          label="What is in a row of the table"
          width={860}
          height={170}
          caption="What the database shows. Even the name of the website is inside the locked part."
          boxes={[
            {
              id: "owner",
              x: 0,
              y: 20,
              w: 130,
              h: 110,
              title: "owner",
              text: "Your account's id",
              tone: "readable",
            },
            {
              id: "id",
              x: 146,
              y: 20,
              w: 130,
              h: 110,
              title: "id",
              text: "Random, says nothing",
              tone: "readable",
            },
            {
              id: "version",
              x: 292,
              y: 20,
              w: 130,
              h: 110,
              title: "version",
              text: "Goes up by one with each change",
              tone: "readable",
            },
            {
              id: "iv",
              x: 438,
              y: 20,
              w: 130,
              h: 110,
              title: "iv",
              text: "12 random bytes, never used twice",
              tone: "readable",
            },
            {
              id: "data",
              x: 584,
              y: 20,
              w: 276,
              h: 110,
              title: "data",
              text: "Name, kind, username, password, website, note, and up to 5 earlier passwords",
              tone: "locked",
            },
          ]}
          arrows={[]}
        />
        <Reasons
          why="A list of the websites you use is private as well. And without the spaces at the end, the length of what is locked would tell roughly how long a password is."
          way="The vault, the entry and the version are a part of the lock (“additional data”). Whoever can write to the database can't swap two entries, or pass an old one off as a newer version: it would no longer open, and the page says so."
          catch="The database still shows how many things you keep and when they were changed. And someone who can write to it could put back a whole older copy, which looks real."
        />
      </Part>

      <Part
        {...titleOf("reading")}
        lead="The rules are tried in this order, and the first one that fits wins. The order is most of the work: “forgot my password” must not delete anything."
      >
        <Diagram
          label="How a sentence is understood"
          width={860}
          height={760}
          boxes={[
            {
              id: "t",
              x: 60,
              y: 0,
              w: 300,
              h: 56,
              title: "What you typed",
              tone: "readable",
            },
            ...(
              [
                [
                  "lock",
                  "Is it “lock”, “help” or “list everything”?",
                  "Do that",
                ],
                [
                  "make",
                  "“Make a strong password for …”?",
                  "Make one of 20 characters, to save",
                ],
                [
                  "remove",
                  "“Delete …”, “forget about …”?",
                  "Find it, then ask whether to delete it",
                ],
                [
                  "ask",
                  "A question, that doesn't begin with “save”?",
                  "Look for it",
                ],
                [
                  "said",
                  "“password for X is Y”, or “X password: Y”?",
                  "Show a card with X and Y",
                ],
                ["line", "“X: user / password”?", "Show a card with all three"],
                ["fact", "“My passport number is …”?", "A secret, with a name"],
                ["note", "“Remember that …”?", "A private note"],
              ] as const
            ).flatMap(([id, title, then], index) => [
              {
                id,
                x: 60,
                y: 88 + index * 76,
                w: 300,
                h: 50,
                title,
                asks: true,
              },
              {
                id: `${id}-then`,
                x: 500,
                y: 88 + index * 76,
                w: 300,
                h: 50,
                title: then,
              },
            ]),
            {
              id: "unsure",
              x: 60,
              y: 704,
              w: 300,
              h: 56,
              title: "“I didn't get that”",
              text: "With the offer to keep it as a note",
            },
          ]}
          arrows={[
            { from: "t", to: "lock" },
            ...[
              "lock",
              "make",
              "remove",
              "ask",
              "said",
              "line",
              "fact",
              "note",
            ].flatMap((id, index, all) => [
              {
                from: id,
                to: `${id}-then`,
                sides: ["right", "left"] as ["right", "left"],
                label: "Yes",
              },
              { from: id, to: all[index + 1] ?? "unsure" },
            ]),
          ]}
        />
        <Table
          label="What the rules take care of"
          head={["The problem", "What is done"]}
          rows={[
            [
              "A typo in the name: “go Bibo”, “netflx”",
              "It is compared with a list of well-known services, by how many letters differ. The card says what you wrote, and one press brings it back.",
            ],
            [
              "A typo in the password",
              "Nothing. A password is never corrected, as nobody can know what is a typo in it.",
            ],
            [
              "“…is xyz333.”",
              "Is the full stop a part of it? The card shows one reading and offers the other.",
            ],
            [
              "“…is correct horse battery staple”",
              "Passwords can have spaces. Where the sentence seems to go on after it, both readings are offered.",
            ],
            [
              "Your own message in the chat",
              "The secret in it is covered with dots right away.",
            ],
          ]}
        />
        <Reasons
          why="Typing it the way you would say it was the whole idea. A form with six fields is why people keep passwords in a notes app."
          way="Every rule is a small function without side effects, with more than 50 sentences as tests. When a sentence is misunderstood, it becomes another test."
          catch="It is made for English sentences. Everything else can be added with the plus button, which doesn't depend on any rule."
        />
      </Part>

      <Part
        {...titleOf("asking")}
        lead="Everything is opened on the page already, so the search runs there. The server doesn't learn what you look for, or that you looked."
      >
        <Diagram
          label="How an entry is found"
          width={860}
          height={400}
          boxes={[
            {
              id: "q",
              x: 0,
              y: 0,
              w: 250,
              h: 84,
              title: "The question",
              text: "“trying to log into go bibo, what's the password”",
              tone: "readable",
            },
            {
              id: "w",
              x: 305,
              y: 0,
              w: 250,
              h: 84,
              title: "Words that matter",
              text: "go, bibo",
              tone: "readable",
            },
            {
              id: "r",
              x: 610,
              y: 0,
              w: 250,
              h: 84,
              title: "Put together too",
              text: "go, bibo, gobibo",
              tone: "readable",
            },
            {
              id: "s",
              x: 610,
              y: 145,
              w: 250,
              h: 96,
              title: "Every entry gets points",
              text: "Same name 1, near it up to 0.95, website 0.9, username 0.8, note 0.5",
            },
            {
              id: "b",
              x: 305,
              y: 161,
              w: 250,
              h: 64,
              title: "Is one clearly the best?",
              asks: true,
            },
            {
              id: "one",
              x: 0,
              y: 161,
              w: 220,
              h: 64,
              title: "“Here it is.”",
              text: "Under dots, with a copy button",
            },
            {
              id: "any",
              x: 305,
              y: 290,
              w: 250,
              h: 64,
              title: "Does any fit at all?",
              asks: true,
            },
            {
              id: "some",
              x: 0,
              y: 290,
              w: 220,
              h: 64,
              title: "“It could be one of these.”",
              text: "Up to six",
            },
            {
              id: "none",
              x: 610,
              y: 290,
              w: 250,
              h: 64,
              title: "“Nothing under that name”",
            },
          ]}
          arrows={[
            { from: "q", to: "w", sides: ["right", "left"] },
            { from: "w", to: "r", sides: ["right", "left"] },
            { from: "r", to: "s" },
            { from: "s", to: "b", sides: ["left", "right"] },
            { from: "b", to: "one", sides: ["left", "right"], label: "Yes" },
            { from: "b", to: "any", label: "No" },
            {
              from: "any",
              to: "some",
              sides: ["left", "right"],
              label: "Yes",
            },
            {
              from: "any",
              to: "none",
              sides: ["right", "left"],
              label: "No",
            },
          ]}
        />
        <Reasons
          why="You should never get the wrong password with great confidence. With two Gmail accounts, showing both is better than guessing."
          way="Names are short, so counting how many letters differ works better than a search by meaning, and it can be explained. “And the username?” has no name in it, so it means the one that was shown last."
          catch="All entries are opened together, which is fine for the 2,000 that one person can have, and would not be for a million."
        />
      </Part>

      <Part
        {...titleOf("pika")}
        lead="Pika is the app's assistant. It can hear, read the page and talk to online AIs. Two things had to be closed: this page, and the rest of the app."
      >
        <Diagram
          label="Pika before and after"
          width={860}
          height={400}
          caption="The gap was real: before the change, the sentence went through the filter as it was."
          boxes={[
            {
              id: "a",
              x: 0,
              y: 0,
              w: 250,
              h: 84,
              title: "Said to Pika, anywhere",
              text: "“my password for go Bibo is xyz333”",
              tone: "readable",
            },
            {
              id: "b",
              x: 305,
              y: 0,
              w: 250,
              h: 84,
              title: "The old filter",
              text: "Only knew “my go Bibo password is …”",
            },
            {
              id: "c",
              x: 610,
              y: 0,
              w: 250,
              h: 84,
              title: "An online AI",
              text: "Could have read xyz333",
              tone: "readable",
            },
            {
              id: "b2",
              x: 305,
              y: 130,
              w: 250,
              h: 84,
              title: "The new filter",
              text: "“password for X is Y”, “Y is my password”, PINs",
            },
            {
              id: "c2",
              x: 610,
              y: 130,
              w: 250,
              h: 84,
              title: "Nothing to read",
              text: "“Keep passwords in Secret Keeper”",
              tone: "stop",
            },
            {
              id: "p",
              x: 0,
              y: 290,
              w: 250,
              h: 84,
              title: "Opening Secret Keeper",
              text: "With Pika open, maybe listening",
            },
            {
              id: "p2",
              x: 305,
              y: 290,
              w: 250,
              h: 84,
              title: "The dock sees the address",
              text: "Closes the panel, stops the microphone and the live call",
            },
            {
              id: "p3",
              x: 610,
              y: 290,
              w: 250,
              h: 84,
              title: "Pika is off",
              text: "Its button and its shortcut too",
              tone: "stop",
            },
          ]}
          arrows={[
            { from: "a", to: "b", sides: ["right", "left"], label: "Before" },
            { from: "b", to: "c", sides: ["right", "left"] },
            { from: "a", to: "b2", sides: ["bottom", "left"], label: "Now" },
            { from: "b2", to: "c2", sides: ["right", "left"] },
            { from: "p", to: "p2", sides: ["right", "left"] },
            { from: "p2", to: "p3", sides: ["right", "left"] },
          ]}
        />
        <Reasons
          why="Locking a password well is worth nothing if the assistant beside it reads the same screen and sends it to another company."
          way="Off is safer than careful. Hiding single fields from Pika would work until somebody adds one and forgets the mark, while off covers everything, also what is built later. The mark is on the page as well, as a second net."
          catch="The filter on other pages knows patterns, and a sentence it doesn't know gets through. Speech that was turned into text by the browser may have gone to the maker of the browser before any filter. That is why there is no microphone here."
        />
      </Part>

      <Part
        {...titleOf("sentry")}
        lead="Sentry tells us when something breaks. To do so it records what happened, and it was set to record everything it can. So the question was what really leaves, and it was measured."
      >
        <Diagram
          label="The five ways to Sentry, and what closes each"
          width={860}
          height={520}
          boxes={[
            ...(
              [
                [
                  "The sign-in cookie",
                  "With every request in the whole app",
                  "Taken out of every report",
                  "withoutKeys, dataCollection",
                ],
                [
                  "Bodies of requests",
                  "Locks, and the proof of the answers",
                  "The address is left out on the server",
                  "ignoreIncomingRequestBody",
                ],
                [
                  "Recording of the screen",
                  "The open vault",
                  "The page and its dialog are blocked",
                  "data-sentry-block",
                ],
                [
                  "Notes beside the recording",
                  "Names of buttons that were pressed",
                  "Dropped while the address is this page",
                  "beforeAddRecordingEvent, beforeBreadcrumb",
                ],
                [
                  "Timing of each press",
                  "Takes the label of the button",
                  "No entry's name is ever in a label",
                  "Screen-reader text instead",
                ],
              ] as const
            ).flatMap(([way, what, stop, how], index) => [
              {
                id: `w${index}`,
                x: 0,
                y: index * 108,
                w: 250,
                h: 84,
                title: way,
                text: what,
                tone: "readable" as const,
              },
              {
                id: `s${index}`,
                x: 305,
                y: index * 108,
                w: 300,
                h: 84,
                title: stop,
                text: how,
                tone: "stop" as const,
              },
            ]),
            {
              id: "sentry",
              x: 690,
              y: 213,
              w: 170,
              h: 90,
              title: "Sentry",
              text: "Still hears that something broke, and where",
            },
          ]}
          arrows={[0, 1, 2, 3, 4].flatMap((index) => [
            {
              from: `w${index}`,
              to: `s${index}`,
              sides: ["right", "left"] as ["right", "left"],
            },
            {
              from: `s${index}`,
              to: "sentry",
              sides: ["right", "left"] as ["right", "left"],
              dashed: true,
            },
          ])}
        />
        <Table
          label="What was measured"
          head={["In one trial of the vault", "Old settings", "New settings"]}
          rows={[
            ["Reports that were sent", "137", "134"],
            ["With a cookie that signs someone in", "127", "0"],
            ["With a request body", "0", "0"],
            ["With a password, an answer or a key", "0", "0"],
            ["A made-up error still arrives", "Yes", "Yes"],
          ]}
        />
        <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">
          A copy of the app ran on one computer, with a small program in the
          place of Sentry that kept everything it was sent. The result was a
          surprise. The bodies of requests, which the settings allow, were never
          in it. The sign-in cookie was in nearly every report, and nobody had
          looked for that.
        </p>
        <Reasons
          why={
            <>
              Whoever reads that cookie can use the app as that person, without
              a password. They still can&apos;t open the vault, but they get{" "}
              {TRIES} tries at the questions, and could delete it. An empty{" "}
              <Code>dataCollection</Code> setting looks like “collect nothing”,
              and means “everything”.
            </>
          }
          way="Turning Sentry off would make other bugs harder to find. So it loses only what it never needed: the cookie everywhere, and the page of the vault. Most ways are closed twice, once by a setting and once right before a report leaves. The bodies are closed too, as the next version of Sentry may well send them."
          catch="It was measured with a stand-in, and not in the real Sentry account. Reports from before the change may still have cookies in them. Signing everyone out once makes those useless."
        />
      </Part>

      <Part
        {...titleOf("thief")}
        lead="A good test for a design like this: take one piece after the other, give it to a thief, and see what they can do with it."
      >
        <Table
          label="What a thief can do with each piece"
          head={[
            "They have",
            "They can read",
            "They can guess",
            "What stops them",
          ]}
          rows={[
            [
              "A copy of your Postgres",
              "Your account's id, and how many entries you have",
              "Your master password, slowly",
              `${rounds} rounds for each guess, and at least 10 characters`,
            ],
            [
              "A copy of the app's MongoDB",
              "Which database, and when wrong answers were given",
              "Nothing",
              "There is no lock in it. The half and the questions are encrypted as well",
            ],
            [
              "Both, and the app's secret key",
              "Your questions",
              "Your three answers, in minutes if they are simple",
              "Only hard answers. This is the weakest spot, and it comes with having questions at all",
            ],
            [
              "Your account's password",
              "Nothing in the vault",
              `Your answers, ${TRIES} times, then they wait`,
              "The wait, and the message you get. They can delete the vault, though",
            ],
            [
              "What goes over the network",
              "Nothing in the vault",
              "Nothing",
              "HTTPS, and under it everything is locked already",
            ],
            [
              "Your computer, with the vault open",
              "Everything on the screen",
              "–",
              `The vault locks after ${idle} minutes`,
            ],
            [
              "The Clock Work website itself",
              "What you type from then on",
              "–",
              "Nothing in this design. See below",
            ],
          ]}
        />
      </Part>

      <Part
        {...titleOf("catches")}
        lead="Every design has limits. Knowing them is worth more in a talk than a long list of algorithms."
      >
        <Table
          label="The limits"
          head={["The limit", "Why it is there", "What could be done"]}
          rows={[
            [
              "You have to trust the site",
              "The code that locks comes from the server each time. Whoever takes over the server can send other code.",
              "A browser extension or an app, whose code is checked and doesn't change with each visit",
            ],
            [
              "Simple answers are weak against whoever runs the app",
              "They can have both halves",
              "A setting to have no questions, only the recovery key",
            ],
            [
              "Lose all three ways, lose everything",
              "Otherwise somebody else could open it too",
              "An encrypted backup doesn't help either. Only keeping the recovery key does",
            ],
            [
              "The clipboard",
              "What was copied stays there, and Windows can keep a history",
              "Clearing it after a minute, which browsers only allow while the page is in front",
            ],
            [
              "Deleting needs no master password",
              "Someone who forgot everything has to be able to start again",
              "A waiting time of some days before it is gone",
            ],
            [
              "A bad program on your computer",
              "It sees what you see",
              "Nothing that a website can do",
            ],
          ]}
        />
      </Part>

      <Part
        {...titleOf("interview")}
        lead="Short answers, in the words one would say them."
      >
        <div className="max-w-3xl divide-y rounded-xl border">
          {(
            [
              [
                "Why not store a hash of the password, like for a login?",
                "A login only has to check a password, so a hash is enough. A password manager has to give it back, so it has to be encrypted. The master password is the one that is only ever checked, and even that isn't sent: the lock opens or it doesn't.",
              ],
              [
                "What does zero-knowledge mean here?",
                "The server stores and passes on data that it can't read, and it can't be made to read it either, because it never gets a key. It still knows some things around it, such as how many entries there are and when they change.",
              ],
              [
                "Why AES-GCM and not AES-CBC?",
                "GCM also notices when something was changed. With CBC one needs a second step for that, and forgetting it, or doing it in the wrong order, is a well-known mistake. GCM has one rule: never use an IV twice with the same key. Each lock gets 12 new random bytes, which is safe for far more entries than a person has.",
              ],
              [
                "What is the additional data for?",
                "It ties what is locked to its place. The same key locks every entry, so without it someone with write access could put the locked password of one site in the row of another, and it would open there.",
              ],
              [
                "Why two different hashes, PBKDF2 and HKDF?",
                "PBKDF2 is slow on purpose, for things a person made up. HKDF is fast and is for turning something random into several keys. Using the slow one everywhere only costs time, and using the fast one on a password would be a mistake.",
              ],
              [
                "How does the server check the answers without knowing them?",
                "The browser makes two values from the answers. One is a proof, and the server has the hash of it. The other is half of a key and never leaves the browser. Knowing one doesn't help with the other.",
              ],
              [
                "Why not limit the tries in the browser?",
                "Because a thief doesn't use our page. Any limit has to be where the thief can't change it, which is why the server holds something that they need.",
              ],
              [
                "What happens when two tabs change the same entry?",
                "Each change carries the next version number, and the database only takes it if the one before is still there. The second tab is told to open the vault again, and nothing is overwritten silently.",
              ],
              [
                "Why isn't the master password asked from the server in any way?",
                "Then it would be in its memory, maybe in a log, and in every copy of its traffic. What isn't sent doesn't need to be protected.",
              ],
              [
                "What would you do next?",
                "Fingerprint unlock with passkeys, an import from the browser, an encrypted backup, and a strict content security policy for this page, so that a foreign script couldn't send anything out.",
              ],
              [
                "What was the hardest decision?",
                "The three questions. They make the vault easier to open for the owner and for everybody else. Splitting the key between two databases keeps them from being the weakest door for most thieves, and the page says for whom it still is.",
              ],
            ] as const
          ).map(([question, answer]) => (
            <details key={question} className="group px-4">
              <summary className="cursor-pointer py-3 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                {question}
              </summary>
              <p className="pb-4 text-sm leading-relaxed text-muted-foreground">
                {answer}
              </p>
            </details>
          ))}
        </div>
      </Part>

      <Part
        {...titleOf("code")}
        lead="For when you want to change something, or show it in the editor."
      >
        <Table
          label="Files of Secret Keeper"
          head={["File", "What it does", "Tested"]}
          rows={[
            [
              <Code key="1">features/keeper/lib/crypto.ts</Code>,
              "Every lock and key",
              "Yes",
            ],
            [
              <Code key="2">features/keeper/lib/read.ts</Code>,
              "Understands a sentence",
              "Yes, with more than 50 sentences",
            ],
            [
              <Code key="3">features/keeper/lib/find.ts</Code>,
              "Finds an entry, with typos",
              "Yes",
            ],
            [
              <Code key="4">features/keeper/server/library.ts</Code>,
              "The two tables in the person's Postgres",
              "Yes, with a real Postgres in memory",
            ],
            [
              <Code key="5">features/keeper/server/tries.ts</Code>,
              "How many tries, how long to wait",
              "Yes",
            ],
            [
              <Code key="6">features/keeper/server/questions.ts</Code>,
              "The server's half, and writing tries down",
              "In a trial in the browser",
            ],
            [
              <Code key="7">features/keeper/hooks/use-vault.ts</Code>,
              "The open vault, and locking it when idle",
              "In a trial in the browser",
            ],
            [
              <Code key="8">app/api/secret-keeper/route.ts</Code>,
              "The only way in and out of the server",
              "In a trial in the browser",
            ],
            [
              <Code key="9">features/pika/lib/secrets.ts</Code>,
              "Hides passwords in what Pika hears",
              "Yes",
            ],
            [
              <Code key="10">lib/sentry-report.ts</Code>,
              "Keeps cookies and the vault out of Sentry",
              "Yes, and in a trial",
            ],
          ]}
        />
      </Part>
    </Guide>
  )
}
