"use client"

import { useState, type ComponentProps } from "react"
import { CheckIcon, CopyIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"

/** Copies a text, and shows for a moment that it did. Without children it is only the sign. */
export function CopyButton({
  text,
  label,
  children,
  ...props
}: {
  text: string
  /** What is copied: "the UPI transaction ID". */
  label: string
} & Omit<ComponentProps<typeof Button>, "onClick">) {
  const [copied, setCopied] = useState(false)
  const Icon = copied ? CheckIcon : CopyIcon
  const copy = () =>
    navigator.clipboard.writeText(text).then(
      () => {
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
      },
      () => toast.error("Copying didn't work. Select the text instead.")
    )
  return (
    <Button
      type="button"
      variant="ghost"
      size={children ? "xs" : "icon-xs"}
      aria-label={children ? undefined : `Copy ${label}`}
      title={`Copy ${label}`}
      {...props}
      onClick={() => void copy()}
    >
      <Icon />
      {children}
      <span role="status" className="sr-only">
        {copied ? "Copied" : ""}
      </span>
    </Button>
  )
}
