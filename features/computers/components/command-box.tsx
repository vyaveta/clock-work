"use client"

import { useSyncExternalStore } from "react"
import { CopyButton } from "@/features/executions/components/history/client-bits"

const noop = () => () => {}
/** Whether this browser runs on Windows, where commands look a little different. */
export const useIsWindows = () =>
  useSyncExternalStore(
    noop,
    () => /Windows/.test(navigator.userAgent),
    () => true
  )
/** The app's own address. Empty while rendering on the server. */
export const useOrigin = () =>
  useSyncExternalStore(
    noop,
    () => window.location.origin,
    () => ""
  )

/** A command to copy into a terminal. The code in one connects a computer to this account, so Pika doesn't read it. */
export function CommandBox({ command }: { command: string }) {
  return (
    <div
      data-pika="secret"
      className="flex items-start gap-2 rounded-lg border bg-muted/40 py-2 pr-2 pl-3"
    >
      <code className="min-w-0 flex-1 py-0.5 font-mono text-xs leading-relaxed break-all select-all">
        {command}
      </code>
      <CopyButton value={command} className="shrink-0" />
    </div>
  )
}
