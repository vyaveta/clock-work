"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { parseAsString, useQueryState } from "nuqs"
import { toast } from "sonner"
import * as api from "../client/api"
import { hear } from "../client/hear"
import type { Recorded } from "../client/recorder"
import type { Change, Chat, Message } from "../types"
import { useChoice } from "./use-choice"
import { useMoney } from "./use-money"

/** What is on its way. It stays here with everything in it, so that it can be sent again when something fails. */
export type Pending = {
  chat: string
  text: string
  image: api.Upload | null
  recorded: Recorded | null
  stage: "hearing" | "seeing" | "thinking" | "failed"
  problem: string
  /** Sending the same again would fail the same way. */
  isFinal: boolean
}

export type Said = Pick<Pending, "text" | "image" | "recorded">

const NEW = "new"

/** The chats with Pika about money: the list, the one that is open, and what is being sent. */
export function useChat() {
  const { overview, setup, set } = useMoney()
  const queryClient = useQueryClient()
  const place =
    overview.place.kind === "ready" ? overview.place.database.id : ""
  const choice = useChoice(setup)
  const [param, setParam] = useQueryState("chat", parseAsString)
  /** The ID that the next new chat gets. */
  const [fresh, setFresh] = useState(() => crypto.randomUUID())
  const [pending, setPending] = useState<Pending | null>(null)
  const isBusy = useRef(false)

  const chats = useQuery({
    queryKey: ["money-chats", place],
    queryFn: async () => (await api.openChats()).chats,
    staleTime: 60_000,
    retry: 1,
  })
  const setChats = useCallback(
    (update: (chats: Chat[]) => Chat[]) =>
      queryClient.setQueryData<Chat[]>(["money-chats", place], (before) =>
        update(before ?? [])
      ),
    [queryClient, place]
  )
  // It goes on where it stopped, unless they want a new one.
  const id = param === NEW ? null : (param ?? chats.data?.[0]?.id ?? null)
  const messages = useQuery({
    queryKey: ["money-chat", place, id],
    queryFn: async () => (await api.openMessages(id!)).messages,
    enabled: id !== null,
    staleTime: 60_000,
    retry: 1,
  })
  const setMessages = useCallback(
    (chat: string, update: (messages: Message[]) => Message[]) =>
      queryClient.setQueryData<Message[]>(
        ["money-chat", place, chat],
        (before) => update(before ?? [])
      ),
    [queryClient, place]
  )

  const open = useCallback(
    (chat: string | null) => void setParam(chat ?? NEW, { history: "push" }),
    [setParam]
  )

  const run = useCallback(
    async (item: Pending) => {
      if (isBusy.current) return
      isBusy.current = true
      const { chat, image, recorded } = item
      let { text } = item
      const show = (change: Partial<Pending>) =>
        setPending({ ...item, text, problem: "", ...change })
      const arrived = (chatNow: Chat, added: Message[]) => {
        setMessages(chat, (before) => [
          ...before.filter(({ id }) => !added.some((one) => one.id === id)),
          ...added,
        ])
        setChats((before) => [
          chatNow,
          ...before.filter((one) => one.id !== chat),
        ])
        setPending(null)
        void setParam(chat)
        setFresh((id) => (id === chat ? crypto.randomUUID() : id))
      }
      const known =
        queryClient.getQueryData<Message[]>(["money-chat", place, chat])?.at(-1)
          ?.id ?? 0
      try {
        if (recorded && !text) {
          show({ stage: "hearing" })
          text = await hear(setup, recorded.wav)
          if (!text && !image) {
            show({
              stage: "failed",
              isFinal: true,
              problem:
                "I couldn't hear any words in that. Try again a little closer to the microphone.",
            })
            return
          }
        }
        show({ stage: image ? "seeing" : "thinking" })
        const answer = await api.sendMessage({
          chat,
          text,
          image,
          voice: recorded?.voice ?? null,
          choice,
        })
        set(answer.money)
        arrived(answer.chat, answer.messages)
      } catch (error) {
        const { status = 0, message } = error as api.MoneyProblem
        // The connection broke, but it may have arrived. Sending it again would say it twice.
        if (status === 0 || status >= 500) {
          const now = await api.openMessages(chat).catch(() => null)
          const added = now?.messages.filter((one) => one.id > known) ?? []
          if (added.some((one) => one.who === "you" && one.text === text)) {
            void queryClient.invalidateQueries({ queryKey: ["money", place] })
            arrived(
              {
                id: chat,
                title: "Chat",
                updatedAt: new Date().toISOString(),
              },
              added
            )
            void queryClient.invalidateQueries({
              queryKey: ["money-chats", place],
            })
            return
          }
        }
        show({ stage: "failed", problem: message, isFinal: false })
      } finally {
        isBusy.current = false
      }
    },
    [choice, place, queryClient, set, setChats, setMessages, setParam, setup]
  )

  const target = id ?? fresh
  const send = useCallback(
    (said: Said) =>
      run({
        ...said,
        chat: target,
        stage: "thinking",
        problem: "",
        isFinal: false,
      }),
    [run, target]
  )

  /** A card was pressed. False: it didn't work, and they were told. */
  const press = useCallback(
    async (
      message: number,
      card: number,
      what: "take" | "decline",
      edited?: Change
    ) => {
      try {
        const done =
          what === "take"
            ? await api.takeCard(message, card, edited)
            : await api.declineCard(message, card)
        set(done.money)
        setMessages(target, (all) =>
          all.map((one) => (one.id === message ? done.message : one))
        )
        return true
      } catch (error) {
        toast.error("That didn't work", {
          description: (error as Error).message,
        })
        return false
      }
    },
    [set, setMessages, target]
  )

  const manage = useCallback(
    async (work: () => Promise<{ chats: Chat[] }>) => {
      try {
        const { chats } = await work()
        setChats(() => chats)
        return true
      } catch (error) {
        toast.error("That didn't work", {
          description: (error as Error).message,
        })
        return false
      }
    },
    [setChats]
  )
  const rename = (chat: string, title: string) =>
    manage(() => api.renameChat(chat, title))
  const remove = async (chat: string) => {
    if (await manage(() => api.removeChat(chat))) {
      queryClient.removeQueries({ queryKey: ["money-chat", place, chat] })
      if (chat === id) void setParam(null)
    }
  }

  // Leaving while something is on its way would lose what was recorded.
  const isOnItsWay = pending !== null && pending.stage !== "failed"
  useEffect(() => {
    if (!isOnItsWay) return
    const ask = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener("beforeunload", ask)
    return () => window.removeEventListener("beforeunload", ask)
  }, [isOnItsWay])

  return {
    id,
    chats,
    messages,
    choice,
    /** Only when it belongs to the chat that is open. */
    pending: pending?.chat === target ? pending : null,
    isBusy: isOnItsWay,
    open,
    send,
    again: () => pending && void run(pending),
    discard: () => setPending(null),
    press,
    rename,
    remove,
  }
}
export type ChatState = ReturnType<typeof useChat>
