"use client"

import { Button } from "@/components/ui/button"
import { togglePanel, usePanel } from "../client/panel"
import { Orb } from "./orb"

/** Opens Pika, from the header of every page. */
export function PikaButton() {
  const { open } = usePanel()
  return (
    <Button
      variant="ghost"
      onClick={togglePanel}
      data-pika="frame"
      aria-label={open ? "Close Pika" : "Ask Pika"}
      aria-expanded={open}
      aria-keyshortcuts="Control+K Meta+K"
      title="Ask Pika (Ctrl K)"
      className="gap-2 px-2.5 text-muted-foreground hover:text-foreground"
    >
      <Orb className="size-5" />
      <span className="hidden sm:inline">Pika</span>
    </Button>
  )
}
