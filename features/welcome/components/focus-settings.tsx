"use client"

import { useOptimistic, useTransition } from "react"
import { RadioGroup as RadioGroupPrimitive } from "radix-ui"
import { toast } from "sonner"
import {
  OptionCard,
  Section,
  Setting,
} from "@/features/settings/components/section"
import { changeFocus } from "../actions"
import { FOCUSES, type Focus } from "../lib/focus"
import { FOCUS_ICON } from "./focus-icon"

/** The welcome question, once it is answered. The sidebar follows at once. */
export function FocusSettings({ focus }: { focus: Focus | null }) {
  const [shown, setShown] = useOptimistic(focus)
  const [, startSaving] = useTransition()

  const change = (value: string) =>
    startSaving(async () => {
      setShown(value as Focus)
      const problem = await changeFocus(value as Focus).catch(
        () => "Check your connection and try again."
      )
      if (problem)
        toast.error("Your sidebar was not changed", { description: problem })
    })

  return (
    <Section
      title="Your sidebar"
      description="What you use Clock Work for. Saved to your account, for every device."
    >
      <Setting
        label="Show me this first"
        description="It leads the sidebar and opens when you sign in. The rest stays close by."
        wide
      >
        <RadioGroupPrimitive.Root
          value={shown ?? ""}
          onValueChange={change}
          aria-label="What you use Clock Work for"
          className="grid gap-3 sm:grid-cols-2"
        >
          {FOCUSES.map(({ id, label, about }) => {
            const Icon = FOCUS_ICON[id]
            return (
              <OptionCard
                key={id}
                value={id}
                label={label}
                className="flex items-center gap-3 p-3 pr-9"
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-muted">
                  <Icon aria-hidden className="size-5 text-muted-foreground" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{label}</span>
                  <span className="block text-xs text-muted-foreground">
                    {about}
                  </span>
                </span>
              </OptionCard>
            )
          })}
        </RadioGroupPrimitive.Root>
      </Setting>
    </Section>
  )
}
