"use client"

import { useEffect, useRef } from "react"

/** Brings a session to the top of the screen when it starts, so its buttons are there without scrolling for each word. */
export function useTop<T extends HTMLElement = HTMLDivElement>() {
  const top = useRef<T>(null)
  useEffect(() => {
    top.current?.scrollIntoView({ block: "start" })
  }, [])
  return top
}
