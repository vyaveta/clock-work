"use client"

import { useEffect, useMemo } from "react"
import dynamic from "next/dynamic"
import { ErrorBoundary } from "react-error-boundary"
import { Button } from "@/components/ui/button"
import { closePanel, openPanel, usePanel } from "../client/panel"
import { FRAME } from "./frame"

const PikaPanel = dynamic(
  () => import("./pika-panel").then((module) => module.PikaPanel),
  {
    ssr: false,
    loading: () => (
      <div
        role="status"
        className={`${FRAME} p-6 text-sm text-muted-foreground`}
      >
        Waking Pika…
      </div>
    ),
  }
)

/**
 * Where Pika lives: in the dashboard layout, which stays while the pages inside it change, so a conversation carries on
 * when Pika opens another page. Everything else of it is only loaded when it is first opened.
 */
export function PikaDock({
  userId,
  isAdmin,
  home,
  hidden,
}: {
  userId: string
  isAdmin: boolean
  /** The page that opens first for them. */
  home: string
  /** Pages they can't open. */
  hidden: string[]
}) {
  const { open } = usePanel()
  // The same list for as long as it says the same: the layout around this is drawn again with every change to it.
  const said = hidden.join(" ")
  const closed = useMemo(() => (said ? said.split(" ") : []), [said])

  useEffect(() => {
    if (open) return
    const pressed = (event: KeyboardEvent) => {
      const shortcut =
        event.key.toLowerCase() === "k" &&
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        !event.shiftKey
      if (!shortcut || event.repeat || event.defaultPrevented) return
      event.preventDefault()
      openPanel()
    }
    window.addEventListener("keydown", pressed)
    return () => window.removeEventListener("keydown", pressed)
  }, [open])

  if (!open) return null
  return (
    // Whatever goes wrong in Pika, the page behind it stays.
    <ErrorBoundary
      fallbackRender={({ resetErrorBoundary }) => (
        <div role="alert" className={`${FRAME} space-y-3 p-5 text-sm`}>
          <p>Pika could not be opened. Reload the page, or try again.</p>
          <div className="flex gap-2">
            <Button size="sm" onClick={resetErrorBoundary}>
              Try again
            </Button>
            <Button size="sm" variant="ghost" onClick={closePanel}>
              Close
            </Button>
          </div>
        </div>
      )}
    >
      <PikaPanel
        userId={userId}
        isAdmin={isAdmin}
        home={home}
        hidden={closed}
      />
    </ErrorBoundary>
  )
}
