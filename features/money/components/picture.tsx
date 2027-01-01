"use client"

import type { ReactNode } from "react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"

/** A screenshot that opens large when it is pressed. */
export function Picture({
  src,
  children,
}: {
  src: string
  /** What is pressed. One element. */
  children: ReactNode
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Screenshot</DialogTitle>
          <DialogDescription>
            Kept in your own database. Only you can open it.
          </DialogDescription>
        </DialogHeader>
        {/* Private and in the person's own database, so the image optimiser has no business with it. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt="Screenshot of the payment"
          className="mx-auto max-h-[70dvh] rounded-lg border object-contain"
        />
      </DialogContent>
    </Dialog>
  )
}
