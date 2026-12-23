"use client"

import { useCallback, useState } from "react"
import Image from "next/image"
import { createId } from "@paralleldrive/cuid2"
import { useReactFlow } from "@xyflow/react"
import { Command as CommandPrimitive, useCommandState } from "cmdk"
import { CheckCircle2Icon, CornerDownLeftIcon, LayoutGridIcon, PlusIcon, SearchIcon, type LucideIcon } from "lucide-react"
import { toast } from "sonner"
import { NodeType } from "@/lib/generated/prisma/enums"
import { createDefaultSchedulerConfig } from "@/features/triggers/scheduler-trigger/schedule-utils"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Kbd } from "@/components/ui/kbd"
import { cn } from "@/lib/utils"
import { NODE_CATEGORIES, NODES, isTriggerNode, type NodeCategory, type NodeTypeOptions } from "./node-catalog"

/**
 * Every typed word must appear in the node's name, description or category. cmdk's default
 * fuzzy match lets "trig" match any long text containing t…r…i…g. Name matches rank first.
 */
function matchNode(value: string, search: string, keywords?: string[]) {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean)
    if (!words.length) return 1
    const haystack = [value.replace(/_/g, " "), ...(keywords ?? [])].join(" ").toLowerCase()
    if (!words.every((word) => haystack.includes(word))) return 0
    const name = (keywords?.[0] ?? "").toLowerCase()
    return name.startsWith(words[0]) ? 1 : name.includes(words[0]) ? 0.8 : 0.5
}

const TONE: Record<NodeCategory, string> = {
    trigger: "text-primary",
    ai: "text-amber-600 dark:text-amber-400",
    google: "text-sky-700 dark:text-sky-400",
    social: "text-rose-600 dark:text-rose-400",
    chat: "text-indigo-600 dark:text-indigo-400",
    web: "text-teal-700 dark:text-teal-400",
    data: "text-emerald-700 dark:text-emerald-400",
    flow: "text-violet-600 dark:text-violet-400",
}

function Glyph({ icon, className, imageSize = 20 }: { icon: LucideIcon | string; className?: string; imageSize?: number }) {
    if (typeof icon === "string") return <Image src={icon} alt="" width={imageSize} height={imageSize} className="object-contain" style={{ width: imageSize, height: imageSize }} />
    const Icon = icon
    return <Icon className={className} />
}

function NodeTile({ node, size = "md" }: { node: NodeTypeOptions; size?: "md" | "lg" }) {
    return (
        <span className={cn(
            "flex shrink-0 items-center justify-center border bg-card shadow-xs",
            size === "lg" ? "size-14 rounded-2xl" : "size-10 rounded-xl",
        )}>
            <Glyph icon={node.icon} imageSize={size === "lg" ? 28 : 20} className={cn(size === "lg" ? "size-7" : "size-5", TONE[node.category])} />
        </span>
    )
}

interface NodeSelectorProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    children: React.ReactNode
}

/** "12 nodes", or "2 of 12 nodes" while searching. Must render inside the Command. */
function MatchCount({ searching }: { searching: boolean }) {
    const count = useCommandState((state) => state.filtered.count)
    return (
        <span className="ml-auto tabular-nums">
            {searching ? `${count} of ${NODES.length}` : count} node{(searching ? NODES.length : count) === 1 ? "" : "s"}
        </span>
    )
}

export function NodeSelector({ open, onOpenChange, children }: NodeSelectorProps) {
    const { setNodes, getNodes, screenToFlowPosition } = useReactFlow()
    const [search, setSearch] = useState("")
    const [category, setCategory] = useState<NodeCategory | "all">("all")
    const [active, setActive] = useState("")
    const [wasOpen, setWasOpen] = useState(open)

    // Every opening starts fresh: empty search, all categories, first addable node highlighted.
    if (open !== wasOpen) {
        setWasOpen(open)
        if (open) {
            setSearch("")
            setCategory("all")
            setActive("")
        }
    }

    // Read on every render (not only while open) so the list keeps its order during the close animation.
    const nodes = getNodes()
    const hasManualTrigger = nodes.some((node) => node.type === NodeType.MANUAL_TRIGGER)
    const hasTrigger = nodes.some((node) => isTriggerNode(node.type))

    // A new workflow needs a trigger first; after that, actions are what people add.
    const groups = (hasTrigger ? [...NODE_CATEGORIES.slice(1), NODE_CATEGORIES[0]] : NODE_CATEGORIES)
        .filter((group) => search || category === "all" || group.id === category)
        .map((group) => ({ ...group, nodes: NODES.filter((node) => node.category === group.id) }))

    const activeNode = NODES.find((node) => node.type.toLowerCase() === active.toLowerCase())
    const unavailable = (node: NodeTypeOptions) => node.type === NodeType.MANUAL_TRIGGER && hasManualTrigger

    const addNode = useCallback((selection: NodeTypeOptions) => {
        if (selection.type === NodeType.MANUAL_TRIGGER && getNodes().some((node) => node.type === NodeType.MANUAL_TRIGGER)) {
            toast.error("Only one manual trigger is allowed per workflow")
            return
        }
        setNodes((current) => {
            const hasInitialTrigger = current.some((node) => node.type === NodeType.INITIAL)
            const position = screenToFlowPosition({
                x: window.innerWidth / 2 + (Math.random() - 0.5) * 200,
                y: window.innerHeight / 2 + (Math.random() - 0.5) * 200,
            })
            const newNode = {
                id: createId(),
                data: selection.type === NodeType.SCHEDULE_TRIGGER ? { schedule: createDefaultSchedulerConfig() } : {},
                position,
                type: selection.type,
            }
            // The empty-canvas placeholder is replaced by the first real node.
            return hasInitialTrigger ? [newNode] : [...current, newNode]
        })
        toast.success(`${selection.label} added`, { description: "Double-click it on the canvas to set it up." })
        onOpenChange(false)
    }, [setNodes, getNodes, onOpenChange, screenToFlowPosition])

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogTrigger asChild>{children}</DialogTrigger>
            <DialogContent showCloseButton={false} className="gap-0 overflow-hidden p-0 sm:max-w-4xl">
                <DialogTitle className="sr-only">Add a node</DialogTitle>
                <DialogDescription className="sr-only">Search for a trigger or an action and add it to your workflow.</DialogDescription>

                {/* min-w-0: the dialog is a grid, so without it anything wider than the dialog (a long description, say) widens everything inside. */}
                <CommandPrimitive value={active} onValueChange={setActive} filter={matchNode} loop className="flex min-w-0 flex-col">
                    {/* Search */}
                    <div className="flex items-center gap-3 border-b px-4">
                        <SearchIcon className="size-5 shrink-0 text-muted-foreground" />
                        <CommandPrimitive.Input
                            value={search}
                            onValueChange={setSearch}
                            autoFocus
                            placeholder="Search nodes: Gmail, AI, schedule…"
                            className="h-14 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
                        />
                        <Kbd className="hidden sm:inline-flex">Esc</Kbd>
                    </div>

                    {/* Categories: they wrap onto a second row when the dialog is too narrow for one, so nothing here ever scrolls sideways. */}
                    <div className="flex flex-wrap gap-1 border-b px-3 py-2">
                        {[{ id: "all" as const, label: "All", icon: LayoutGridIcon }, ...NODE_CATEGORIES].map((item) => {
                            const selected = !search && category === item.id
                            const count = item.id === "all" ? NODES.length : NODES.filter((node) => node.category === item.id).length
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => { setSearch(""); setCategory(item.id) }}
                                    className={cn(
                                        "inline-flex h-8 items-center gap-1 rounded-full border px-2 text-sm whitespace-nowrap transition-colors",
                                        selected ? "border-primary/30 bg-primary/10 font-medium text-primary" : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground",
                                    )}
                                >
                                    <Glyph icon={item.icon} imageSize={14} className="size-3.5" />
                                    {item.label}
                                    <span className="text-xs tabular-nums opacity-70">{count}</span>
                                </button>
                            )
                        })}
                    </div>

                    <div className="grid h-[min(62vh,30rem)] md:grid-cols-[minmax(0,1fr)_17rem]">
                        <CommandPrimitive.List className="overflow-y-auto p-2 outline-none [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]">
                            <CommandPrimitive.Empty className="flex flex-col items-center px-6 py-14 text-center">
                                <SearchIcon className="size-8 text-muted-foreground/50" />
                                <p className="mt-3 font-medium">No node matches “{search}”</p>
                                <p className="mt-1 text-sm text-muted-foreground">Try a service name like Gmail, Sheets or Gemini.</p>
                            </CommandPrimitive.Empty>

                            {groups.map((group, index) => (
                                <CommandPrimitive.Group
                                    key={group.id}
                                    heading={
                                        <span className="flex items-center justify-between">
                                            <span>{group.label}</span>
                                            {group.id === "trigger" && !hasTrigger && <span className="font-normal normal-case tracking-normal text-primary">Start here</span>}
                                        </span>
                                    }
                                    className={cn(
                                        "**:[[cmdk-group-heading]]:px-2.5 **:[[cmdk-group-heading]]:pb-1.5 **:[[cmdk-group-heading]]:text-[11px] **:[[cmdk-group-heading]]:font-semibold **:[[cmdk-group-heading]]:tracking-wider **:[[cmdk-group-heading]]:text-muted-foreground **:[[cmdk-group-heading]]:uppercase",
                                        index > 0 ? "mt-3 **:[[cmdk-group-heading]]:pt-1" : "**:[[cmdk-group-heading]]:pt-1",
                                    )}
                                >
                                    {group.nodes.map((node) => {
                                        const blocked = unavailable(node)
                                        return (
                                            <CommandPrimitive.Item
                                                key={node.type}
                                                value={node.type}
                                                keywords={[node.label, node.description, group.label]}
                                                disabled={blocked}
                                                onSelect={() => addNode(node)}
                                                className="group flex cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 transition-colors outline-none data-[disabled=true]:cursor-not-allowed data-[disabled=true]:opacity-50 data-[selected=true]:bg-primary/8"
                                            >
                                                <NodeTile node={node} />
                                                <div className="min-w-0 flex-1">
                                                    <p className="text-sm font-medium">{node.label}</p>
                                                    <p className="truncate text-xs text-muted-foreground">{node.description}</p>
                                                </div>
                                                {blocked
                                                    ? <span className="shrink-0 text-[11px] text-muted-foreground">Already added</span>
                                                    : <CornerDownLeftIcon className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-data-[selected=true]:opacity-100" />}
                                            </CommandPrimitive.Item>
                                        )
                                    })}
                                </CommandPrimitive.Group>
                            ))}
                        </CommandPrimitive.List>

                        {/* Preview of the highlighted node */}
                        {/* The panel is a fixed height, so a long description scrolls inside it while what the node needs and the button stay in view. */}
                        <aside className="hidden min-h-0 flex-col border-l bg-muted/30 md:flex">
                            {activeNode ? (
                                <>
                                    <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-5 [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]">
                                        <div className="flex items-center gap-3">
                                            <NodeTile node={activeNode} size="lg" />
                                            <div className="min-w-0">
                                                <p className="text-lg leading-tight font-semibold tracking-tight">{activeNode.label}</p>
                                                <span className={cn("mt-1.5 inline-flex w-fit items-center gap-1 rounded-full bg-background px-2 py-0.5 text-xs font-medium ring-1 ring-border", TONE[activeNode.category])}>
                                                    {NODE_CATEGORIES.find((item) => item.id === activeNode.category)?.label}
                                                </span>
                                            </div>
                                        </div>
                                        <p className="mt-4 text-sm leading-relaxed text-muted-foreground">{activeNode.details}</p>
                                    </div>
                                    <div className="shrink-0 space-y-4 p-5 pt-4">
                                        <div className="rounded-lg border bg-background/70 p-3">
                                            <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">You will need</p>
                                            <p className="mt-1.5 flex gap-2 text-sm">
                                                <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-primary" />
                                                {activeNode.needs}
                                            </p>
                                        </div>
                                        <Button className="w-full" onClick={() => addNode(activeNode)} disabled={unavailable(activeNode)}>
                                            <PlusIcon className="size-4" />Add to workflow
                                        </Button>
                                    </div>
                                </>
                            ) : (
                                <p className="m-auto p-5 text-center text-sm text-muted-foreground">Highlight a node to see what it does.</p>
                            )}
                        </aside>
                    </div>

                    {/* Keyboard help */}
                    <div className="flex items-center gap-4 border-t bg-muted/30 px-4 py-2.5 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1.5"><Kbd>↑</Kbd><Kbd>↓</Kbd>to move</span>
                        <span className="flex items-center gap-1.5"><Kbd>↵</Kbd>to add</span>
                        <span className="hidden items-center gap-1.5 sm:flex"><Kbd>Esc</Kbd>to close</span>
                        <MatchCount searching={Boolean(search)} />
                    </div>
                </CommandPrimitive>
            </DialogContent>
        </Dialog>
    )
}
