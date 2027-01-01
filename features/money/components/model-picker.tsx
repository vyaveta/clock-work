"use client"

import { useState } from "react"
import { useQueries } from "@tanstack/react-query"
import {
  CheckIcon,
  ChevronDownIcon,
  EyeIcon,
  MicIcon,
  SparklesIcon,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { fetchModels } from "@/features/learning/components/ai-picker"
import type { ProviderId } from "@/features/learning/types"
import { linkFor } from "@/features/pika/lib/chain"
import { cn } from "@/lib/utils"
import { hearersOf } from "../client/hear"
import { choose } from "../hooks/use-choice"
import { useMoney } from "../hooks/use-money"
import { readersOf, type Choice } from "../lib/sight"

/** "openai/gpt-oss-120b" without who made it. */
const short = (model: string) => model.split("/").at(-1)!

/** Who answers in this chat. The person picks a service and a model, or leaves it to Pika. */
export function ModelPicker({ choice }: { choice: Choice | null }) {
  const { setup } = useMoney()
  const [open, setOpen] = useState(false)
  const { settings, keys, statuses } = setup
  const offered = settings.think.flatMap((slot) => {
    const link = linkFor("think", slot, { keys, statuses })
    return link?.key
      ? [
          {
            provider: slot.service as ProviderId,
            credentialId: link.key.id,
            name: link.service.name,
            isPaid: link.service.cost === "paid",
            isResting: link.problem?.kind === "resting",
          },
        ]
      : []
  })
  const lists = useQueries({
    queries: offered.map(({ provider, credentialId }) => ({
      queryKey: ["learning-models", provider, credentialId],
      queryFn: () => fetchModels(provider, credentialId),
      enabled: open,
      staleTime: 5 * 60_000,
      retry: false,
    })),
  })
  const pick = (next: Choice | null) => {
    choose(next)
    setOpen(false)
  }
  const reader = readersOf({ settings, keys, statuses }, choice)[0]
  const hearer = hearersOf(setup)[0]

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="max-w-56 min-w-0"
          aria-label={`Who answers: ${choice ? short(choice.model) : "Automatic"}`}
        >
          <SparklesIcon className="text-primary" />
          <span className="truncate">
            {choice ? short(choice.model) : "Automatic"}
          </span>
          <ChevronDownIcon />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-[min(24rem,calc(100vw-2rem))] gap-0 p-0"
      >
        <Command>
          <CommandInput placeholder="Find a model" />
          <CommandList className="max-h-80">
            <CommandEmpty>No model is called that.</CommandEmpty>
            <CommandGroup>
              <CommandItem value="automatic" onSelect={() => pick(null)}>
                <CheckIcon className={cn(choice && "invisible")} />
                <span>
                  Automatic
                  <span className="block text-xs text-muted-foreground">
                    Your first AI, and the next one when it runs out
                  </span>
                </span>
              </CommandItem>
            </CommandGroup>
            {offered.map((service, index) => {
              const { provider, credentialId, name, isPaid, isResting } =
                service
              const list = lists[index]
              const isChosen = (model: string) =>
                choice?.provider === provider && choice.model === model
              return (
                <CommandGroup
                  key={provider}
                  heading={`${name}${isPaid ? " (paid, on your own key)" : ""}${isResting ? " · resting now" : ""}`}
                >
                  {list.isLoading && (
                    <p
                      role="status"
                      className="px-2 py-1.5 text-xs text-muted-foreground"
                    >
                      Loading its models…
                    </p>
                  )}
                  {list.error && (
                    <p className="px-2 py-1.5 text-xs text-destructive">
                      {list.error.message}
                    </p>
                  )}
                  {(list.data ?? []).map(({ id, displayName, freeTier }) => (
                    <CommandItem
                      key={id}
                      value={`${name} ${displayName ?? ""} ${id}`}
                      onSelect={() =>
                        pick({ provider, credentialId, model: id })
                      }
                    >
                      <CheckIcon className={cn(!isChosen(id) && "invisible")} />
                      <span className="min-w-0 flex-1 truncate" title={id}>
                        {displayName || id}
                      </span>
                      {freeTier && <Badge variant="secondary">free</Badge>}
                    </CommandItem>
                  ))}
                </CommandGroup>
              )
            })}
          </CommandList>
        </Command>
        <div className="space-y-1.5 border-t p-3 text-xs text-muted-foreground">
          <p className="flex items-center gap-2">
            <EyeIcon aria-hidden className="size-3.5 shrink-0" />
            {reader
              ? `Screenshots are read by ${reader.name}, ${short(reader.model)}`
              : "No AI of yours can see pictures. Gemini and Groq can, for free."}
          </p>
          <p className="flex items-center gap-2">
            <MicIcon aria-hidden className="size-3.5 shrink-0" />
            {hearer
              ? `Voice messages are heard by ${hearer.service.name}`
              : "Voice messages need a Groq or Gemini key. Both are free."}
          </p>
          {(reader?.provider === "gemini" ||
            hearer?.service.id === "gemini" ||
            choice?.provider === "gemini") && (
            <p>
              On Gemini&apos;s free tier, Google may use what you send to
              improve its products.
            </p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
