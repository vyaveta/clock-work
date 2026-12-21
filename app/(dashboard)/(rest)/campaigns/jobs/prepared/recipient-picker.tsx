"use client"

import { useId } from "react"
import { cn } from "@/lib/utils"

/** An address with a place to break after the @, so a narrow box splits it into the name and the domain, not in the middle of a word. */
function Address({ email }: { email: string }) {
  const at = email.indexOf("@")
  if (at < 0) return <>{email}</>
  return (
    <>
      {email.slice(0, at + 1)}
      <wbr />
      {email.slice(at + 1)}
    </>
  )
}

/**
 * Which of a job's HR addresses its email goes to. A job can store several, but it gets one email, so the person picks
 * the address here. The caller shows a job with a single address as plain text instead.
 */
export function RecipientPicker({ choices, value, emailed, onChange, disabled, saveLabel = "Save edits", className }: {
  choices: string[]
  value: string
  /** The choices that were already emailed: they can still be picked (sending is where the rules apply), but it says so. */
  emailed: string[]
  onChange: (email: string) => void
  disabled?: boolean
  /** The button that saves the email, named in the hint. */
  saveLabel?: string
  className?: string
}) {
  const name = useId()

  return (
    <fieldset disabled={disabled} className={cn("min-w-0 space-y-2", className)}>
      <legend className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">Send to</legend>
      <div className={cn("space-y-1.5", choices.length > 6 && "max-h-52 overflow-y-auto pr-1")}>
        {choices.map((email) => (
          <label
            key={email}
            className="flex cursor-pointer items-start gap-2 rounded-lg border bg-background px-2.5 py-2 text-sm transition-colors has-[:checked]:border-primary has-[:checked]:bg-primary/5 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60"
          >
            <input
              type="radio"
              name={name}
              value={email}
              checked={value === email}
              onChange={() => onChange(email)}
              className="mt-0.5 size-4 shrink-0 accent-primary"
            />
            <span className="min-w-0 [overflow-wrap:anywhere]">
              <Address email={email} />
              {emailed.includes(email) && (
                <span className="mt-0.5 block text-xs text-amber-700 dark:text-amber-300">Already emailed</span>
              )}
            </span>
          </label>
        ))}
      </div>
      <p className="text-xs leading-5 text-muted-foreground">
        This job has {choices.length} HR emails stored. The email goes to the one you pick. Saved when you press {saveLabel} or Send.
      </p>
    </fieldset>
  )
}
