"use client"

import { useEffect, useState, useSyncExternalStore } from "react"
import { addTime, askPika } from "../client/api"
import { createConversation, START } from "../client/conversation"

/** A conversation for as long as it is on the page. */
export function useConversation(
  language: string,
  scene: string,
  today: string,
  onSaved: () => void
) {
  const [conversation] = useState(() =>
    createConversation({
      ask: (turns, signal) => askPika({ language, scene, turns }, signal),
      addTime: async (minutes) => {
        await addTime({ language, today, minutes: Math.min(60, minutes) })
        onSaved()
      },
      now: () => Date.now(),
    })
  )
  const state = useSyncExternalStore(
    conversation.subscribe,
    conversation.state,
    () => START
  )
  useEffect(() => {
    conversation.begin()
    window.addEventListener("pagehide", conversation.keep)
    return () => {
      window.removeEventListener("pagehide", conversation.keep)
      conversation.end()
    }
  }, [conversation])
  return { conversation, state }
}
