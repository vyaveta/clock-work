"use client"

import { RadioGroup as RadioGroupPrimitive } from "radix-ui"
import { OptionCard, Section } from "@/features/settings/components/section"
import { useSidebarView } from "@/features/sidebar/components/sidebar-context"
import { FOCUSES, openFocuses, type Focus } from "../lib/focus"
import { FOCUS_ICON } from "./focus-icon"

/** The answers to the welcome question, as sidebars to start again from. None is chosen once someone made their own. */
export function TemplatePicker({ onPick }: { onPick: (focus: Focus) => void }) {
  const { focus, isOwn, isAdmin, hidden } = useSidebarView()
  const open = openFocuses(isAdmin ? [] : hidden)
  return (
    <Section
      title="Start from a template"
      description="What you use Clock Work for. It fills your sidebar, and decides which page opens when you sign in."
    >
      <RadioGroupPrimitive.Root
        value={isOwn ? "" : (focus ?? "")}
        onValueChange={(value) => onPick(value as Focus)}
        aria-label="What you use Clock Work for"
        className="grid grid-cols-1 gap-3 px-5 py-4 sm:grid-cols-2"
      >
        {FOCUSES.filter(({ id }) => open.includes(id)).map(
          ({ id, label, about }) => {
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
          }
        )}
      </RadioGroupPrimitive.Root>
    </Section>
  )
}
