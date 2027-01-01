"use client"

import { useEffect, useRef, useState } from "react"
import { ArrowUpIcon, ShieldCheckIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { LIMITS } from "../options"
import { makePassword } from "../lib/crypto"
import { EMPTY, type Draft } from "../lib/entry"
import { about, pick, search } from "../lib/find"
import { covered, understand } from "../lib/read"
import type { VaultActions } from "../hooks/use-vault"
import { EntryCard } from "./entry-card"
import { EntryForm } from "./entry-form"
import { PRIVATE } from "./fields"

type Card =
  | {
      kind: "draft"
      draft: Draft
      written: string | null
      others: string[]
    }
  | { kind: "entries"; ids: string[]; deleting?: boolean }
  /** It wasn't understood. It can still be kept as it is. */
  | { kind: "lost"; typed: string }
type Message = {
  id: number
  who: "you" | "keeper"
  text: string
  card?: Card
}

const EXAMPLES = [
  "My password for Goibibo is xyz333",
  "What's my Goibibo password?",
  "The PIN for my SBI card is 4821",
  "Make a strong password for Netflix",
]
const HELP =
  "Tell me a password the way you'd say it, and I keep it. Ask for it the same way, and I find it, also with a typo in the name. I can keep PINs, Wi-Fi passwords and private notes too. Say “list everything”, “delete” and a name, or “lock”."

/**
 * The conversation. Every answer is worked out on this page by lib/read.ts and lib/find.ts: no AI and no server sees
 * what is typed. It isn't kept, and is gone when the vault is locked.
 */
export function Chat({
  actions,
  onLock,
}: {
  actions: VaultActions
  onLock: () => void
}) {
  const { entries } = actions
  const [messages, setMessages] = useState<Message[]>([])
  const [text, setText] = useState("")
  /** What was shown last, for "and the username?". */
  const [last, setLast] = useState<string | null>(null)
  const ids = useRef(0)
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" })
  }, [messages])

  const make = (who: Message["who"], words: string, card?: Card): Message => ({
    id: ++ids.current,
    who,
    text: words,
    card,
  })
  const settle = (id: number, words: string, card?: Card) =>
    setMessages((all) =>
      all.map((one) => (one.id === id ? { ...one, text: words, card } : one))
    )

  function answerTo(typed: string): { said: string; reply: Message } {
    const meant = understand(typed)
    const say = (words: string, card?: Card, said = typed) => ({
      said,
      reply: make("keeper", words, card),
    })
    const look = (words: string, deleting = false) => {
      const isSame = about(words).length === 0
      const recent = isSame && entries.find(({ id }) => id === last)
      const found = recent ? { one: recent } : pick(entries, words)
      if ("one" in found) {
        setLast(found.one.id)
        return say(deleting ? "This one?" : "Here it is.", {
          kind: "entries",
          ids: [found.one.id],
          deleting,
        })
      }
      if (found.some.length)
        return say("It could be one of these.", {
          kind: "entries",
          ids: found.some.map(({ id }) => id),
        })
      if (!entries.length)
        return say(
          "There is nothing in your vault yet. Tell me a password first."
        )
      return say(
        isSame
          ? "Which one do you mean? Tell me its name, or find it in the list."
          : "I have nothing under that name. Try another word, or look through the list."
      )
    }
    switch (meant.do) {
      case "save": {
        const { draft, written, others } = meant
        return say(
          draft.kind === "note"
            ? "Shall I keep this as a private note?"
            : draft.name
              ? "Is this right? Nothing is saved yet."
              : "What is it for? Give it a name, and I keep it.",
          { kind: "draft", draft, written, others },
          covered(typed, [draft.secret, ...others])
        )
      }
      case "make":
        return say("Here is a strong one. Save it, and then use it there.", {
          kind: "draft",
          draft: { ...EMPTY, name: meant.name, secret: makePassword() },
          written: null,
          others: [],
        })
      case "list":
        return entries.length
          ? say("Everything you keep here:", {
              kind: "entries",
              ids: entries.map(({ id }) => id),
            })
          : say("There is nothing in your vault yet. Tell me a password first.")
      case "ask":
        return look(meant.words)
      case "remove":
        return look(meant.words, true)
      case "help":
        return say(HELP)
      case "unsure":
        return search(entries, typed).length
          ? look(typed)
          : say(
              "I didn't get that. Try “my password for … is …”, or “what's my password for …?”",
              { kind: "lost", typed }
            )
      case "lock":
        return say("")
    }
  }

  const send = (typed: string) => {
    const words = typed.trim()
    if (!words) return
    setText("")
    if (understand(words).do === "lock") return onLock()
    const { said, reply } = answerTo(words)
    setMessages((all) => [...all, make("you", said), reply].slice(-60))
  }

  return (
    <section
      aria-label="Chat with Secret Keeper"
      className="flex h-[calc(100dvh-15rem)] min-h-96 flex-col overflow-hidden rounded-xl border bg-card"
    >
      <div className="flex-1 space-y-4 overflow-y-auto p-4" role="log">
        {messages.length === 0 && (
          <div className="mx-auto flex h-full max-w-md flex-col items-center justify-center gap-4 text-center">
            <ShieldCheckIcon aria-hidden className="size-9 text-primary" />
            <div>
              <h2 className="font-medium">
                Tell me a password, or ask for one
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                I run on this page alone. No AI and no server reads what you
                type here.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              {EXAMPLES.map((example) => (
                <Button
                  key={example}
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-auto min-h-8 whitespace-normal"
                  onClick={() => setText(example)}
                >
                  {example}
                </Button>
              ))}
            </div>
          </div>
        )}
        {messages.map(({ id, who, text: said, card }) => (
          <div key={id} className={cn("flex", who === "you" && "justify-end")}>
            <div
              className={cn(
                "min-w-0 space-y-3 text-sm",
                who === "you"
                  ? "max-w-[85%] rounded-2xl rounded-br-md bg-primary px-3.5 py-2 break-words whitespace-pre-wrap text-primary-foreground"
                  : "w-full max-w-lg"
              )}
            >
              {said && <p>{said}</p>}
              {card?.kind === "draft" && (
                <div className="rounded-xl border bg-background p-3.5">
                  <EntryForm
                    actions={actions}
                    initial={card.draft}
                    written={card.written}
                    others={card.others}
                    shown
                    onSaved={(entry, replaced) => {
                      setLast(entry.id)
                      settle(
                        id,
                        replaced
                          ? "Done. I replaced the one you had."
                          : "Saved, and locked.",
                        { kind: "entries", ids: [entry.id] }
                      )
                    }}
                    onCancel={() => settle(id, "All right, I kept nothing.")}
                  />
                </div>
              )}
              {card?.kind === "entries" &&
                card.ids.map((one) => {
                  const entry = entries.find((other) => other.id === one)
                  return (
                    <div
                      key={one}
                      className="rounded-xl border bg-background p-3.5"
                    >
                      {entry ? (
                        <EntryCard
                          entry={entry}
                          actions={actions}
                          deleting={card.deleting}
                        />
                      ) : (
                        <p className="text-muted-foreground">Deleted.</p>
                      )}
                    </div>
                  )
                })}
              {card?.kind === "lost" && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    settle(id, "Give it a name, and I keep it.", {
                      kind: "draft",
                      draft: { ...EMPTY, kind: "note", note: card.typed },
                      written: null,
                      others: [],
                    })
                  }
                >
                  Keep it as a private note
                </Button>
              )}
            </div>
          </div>
        ))}
        <div ref={end} />
      </div>
      <form
        className="flex items-end gap-2 border-t p-3"
        onSubmit={(event) => {
          event.preventDefault()
          send(text)
        }}
      >
        <textarea
          {...PRIVATE}
          value={text}
          rows={1}
          maxLength={LIMITS.message}
          aria-label="Tell Secret Keeper a password, or ask for one"
          placeholder="My password for … is …"
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.key !== "Enter" ||
              event.shiftKey ||
              event.nativeEvent.isComposing
            )
              return
            event.preventDefault()
            send(text)
          }}
          className="field-sizing-content max-h-40 min-h-9 min-w-0 flex-1 resize-none rounded-lg border border-input bg-transparent px-3 py-1.5 text-base leading-6 outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:text-sm dark:bg-input/30"
        />
        <Button
          type="submit"
          size="icon"
          disabled={!text.trim()}
          aria-label="Send"
        >
          <ArrowUpIcon />
        </Button>
      </form>
    </section>
  )
}
