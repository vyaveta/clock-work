"use client"

import { useState } from "react"
import { BriefcaseBusinessIcon, ChevronsUpDownIcon, LayersIcon, WorkflowIcon, XIcon } from "lucide-react"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"

export type RunSource = { id: string; name: string; kind: "workflow" | "campaign"; runs: number }

const SourceIcon = ({ kind, className }: { kind?: RunSource["kind"]; className?: string }) =>
    kind === "campaign" ? <BriefcaseBusinessIcon className={className} />
        : kind === "workflow" ? <WorkflowIcon className={className} />
            : <LayersIcon className={className} />

/** Searchable workflow filter: each workflow with its run count (or its email count, with unit "email"), plus campaign emails. */
export function SourcePicker({ sources, value, onChange, unit = "run" }: { sources: RunSource[]; value: string | null; onChange: (id: string | null) => void; unit?: "run" | "email" }) {
    const [open, setOpen] = useState(false)
    const selected = sources.find((source) => source.id === value)
    const workflows = sources.filter((source) => source.kind === "workflow")
    const other = sources.filter((source) => source.kind !== "workflow")
    const totalRuns = sources.reduce((sum, source) => sum + source.runs, 0)

    const pick = (id: string | null) => {
        onChange(id)
        setOpen(false)
    }

    const item = (source: RunSource) => (
        <CommandItem
            key={source.id}
            value={`${source.name} ${source.id}`}
            data-checked={source.id === value}
            onSelect={() => pick(source.id)}
            className="gap-2.5 py-2 [&>svg:last-child]:ml-1"
        >
            <span className={cn(
                "flex size-7 shrink-0 items-center justify-center rounded-md border",
                source.id === value ? "border-primary/30 bg-primary/10 text-primary" : "bg-background text-muted-foreground",
            )}>
                <SourceIcon kind={source.kind} className="size-3.5" />
            </span>
            <span className="min-w-0 flex-1 truncate">{source.name}</span>
            <span className="ml-auto shrink-0 text-xs tabular-nums text-muted-foreground">
                {source.runs ? `${source.runs} ${unit}${source.runs === 1 ? "" : "s"}` : `no ${unit}s`}
            </span>
        </CommandItem>
    )

    return (
        <div className="relative sm:w-64">
            <Popover open={open} onOpenChange={setOpen}>
                <PopoverTrigger asChild>
                    <button
                        type="button"
                        role="combobox"
                        aria-expanded={open}
                        aria-controls="execution-source-list"
                        aria-label="Filter by workflow"
                        className={cn(
                            "flex h-9 w-full items-center gap-2.5 rounded-lg border bg-card pr-8 pl-2 text-left text-sm shadow-xs transition-colors outline-none",
                            "hover:bg-muted/60 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
                            selected && "border-primary/30 bg-primary/5",
                        )}
                    >
                        <span className={cn(
                            "flex size-6 shrink-0 items-center justify-center rounded-md",
                            selected ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground",
                        )}>
                            <SourceIcon kind={selected?.kind} className="size-3.5" />
                        </span>
                        <span className={cn("min-w-0 flex-1 truncate", selected ? "font-medium text-foreground" : "text-muted-foreground")}>
                            {selected?.name ?? "All workflows"}
                        </span>
                    </button>
                </PopoverTrigger>
                <PopoverContent id="execution-source-list" align="end" className="w-(--radix-popover-trigger-width) min-w-72 p-0">
                    <Command>
                        <CommandInput placeholder="Find a workflow…" />
                        <CommandList className="max-h-80">
                            <CommandEmpty>No workflow with that name.</CommandEmpty>
                            <CommandGroup>
                                <CommandItem value="all workflows" data-checked={!value} onSelect={() => pick(null)} className="gap-2.5 py-2 [&>svg:last-child]:ml-1">
                                    <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-md border", !value ? "border-primary/30 bg-primary/10 text-primary" : "bg-background text-muted-foreground")}>
                                        <LayersIcon className="size-3.5" />
                                    </span>
                                    <span className="flex-1">All workflows</span>
                                    <span className="ml-auto text-xs tabular-nums text-muted-foreground">{totalRuns} {unit}{totalRuns === 1 ? "" : "s"}</span>
                                </CommandItem>
                            </CommandGroup>
                            {workflows.length > 0 && (
                                <>
                                    <CommandSeparator />
                                    <CommandGroup heading="Workflows">{workflows.map(item)}</CommandGroup>
                                </>
                            )}
                            {other.length > 0 && (
                                <>
                                    <CommandSeparator />
                                    <CommandGroup heading="Campaigns">{other.map(item)}</CommandGroup>
                                </>
                            )}
                        </CommandList>
                    </Command>
                </PopoverContent>
            </Popover>

            {/* Clear sits outside the trigger so it does not open the list. */}
            {selected ? (
                <button
                    type="button"
                    onClick={() => onChange(null)}
                    className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    aria-label="Show all workflows"
                >
                    <XIcon className="size-3.5" />
                </button>
            ) : (
                <ChevronsUpDownIcon className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            )}
        </div>
    )
}
