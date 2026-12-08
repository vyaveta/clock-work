"use client"

import { useSyncExternalStore } from "react"
import Link from "next/link"
import { useTheme } from "next-themes"
import { RadioGroup as RadioGroupPrimitive } from "radix-ui"
import { toast } from "sonner"
import { CheckIcon, LaptopIcon, MoonIcon, RotateCcwIcon, SunIcon, UserRoundIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Kbd, KbdGroup } from "@/components/ui/kbd"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { cn } from "@/lib/utils"
import {
    ACCENTS,
    CANVAS_BACKGROUNDS,
    FONTS,
    TEXT_SIZES,
    isDefaultPreferences,
    type Preferences,
} from "@/lib/preferences"
import { resetPreferences, updatePreferences, usePreferences } from "../hooks/use-preferences"

const noop = () => () => {}
/** False on the server and during hydration, true after: for values only the browser knows. */
const useIsClient = () => useSyncExternalStore(noop, () => true, () => false)
const useIsMac = () => useSyncExternalStore(noop, () => /Mac|iPhone|iPad/.test(navigator.userAgent), () => false)

/* ---------- Layout ---------- */

function Section({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
    return (
        <section className="overflow-hidden rounded-xl border bg-card">
            <header className="border-b px-5 py-4">
                <h2 className="font-medium">{title}</h2>
                <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
            </header>
            <div className="divide-y">{children}</div>
        </section>
    )
}

/** A setting with its control beside it, or below it when the control is wide. */
function Setting({ label, description, htmlFor, wide, children }: {
    label: string
    description?: React.ReactNode
    htmlFor?: string
    wide?: boolean
    children: React.ReactNode
}) {
    return (
        <div className={cn("px-5 py-4", !wide && "flex flex-wrap items-center justify-between gap-x-6 gap-y-3")}>
            <div className="min-w-0 flex-1 basis-60">
                {htmlFor ? (
                    <Label htmlFor={htmlFor} className="text-sm font-medium">{label}</Label>
                ) : (
                    <p className="text-sm font-medium">{label}</p>
                )}
                {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
            </div>
            <div className={cn(wide ? "mt-3" : "shrink-0")}>{children}</div>
        </div>
    )
}

/** A card-style radio button: radix gives it arrow-key navigation and `data-state`. */
function OptionCard({ value, label, className, children }: {
    value: string
    label: string
    className?: string
    children: React.ReactNode
}) {
    return (
        <RadioGroupPrimitive.Item
            value={value}
            aria-label={label}
            className={cn(
                "group/option relative rounded-lg border bg-background text-left outline-none transition-colors",
                "hover:border-foreground/25 focus-visible:ring-[3px] focus-visible:ring-ring/50",
                "data-[state=checked]:border-primary data-[state=checked]:ring-1 data-[state=checked]:ring-primary",
                className,
            )}
        >
            {children}
            <span className="absolute top-2 right-2 hidden size-5 items-center justify-center rounded-full bg-primary text-primary-foreground group-data-[state=checked]/option:flex">
                <CheckIcon className="size-3" />
            </span>
        </RadioGroupPrimitive.Item>
    )
}

/* ---------- Appearance ---------- */

const THEMES = [
    { value: "light", label: "Light", icon: SunIcon },
    { value: "dark", label: "Dark", icon: MoonIcon },
    { value: "system", label: "System", icon: LaptopIcon },
] as const

/** A tiny window in fixed light or dark colors, whatever the current theme is. */
function MiniWindow({ dark }: { dark: boolean }) {
    return (
        <div className={cn("flex h-full gap-1.5 p-2", dark ? "bg-[oklch(0.19_0.007_115)]" : "bg-[oklch(0.975_0.004_100)]")}>
            <div className={cn("w-1/4 space-y-1 rounded-sm p-1", dark ? "bg-[oklch(0.24_0.008_115)]" : "bg-white")}>
                <div className="h-1.5 rounded-full bg-primary/70" />
                <div className={cn("h-1 rounded-full", dark ? "bg-white/15" : "bg-black/10")} />
                <div className={cn("h-1 rounded-full", dark ? "bg-white/15" : "bg-black/10")} />
            </div>
            <div className={cn("flex-1 space-y-1.5 rounded-sm p-1.5", dark ? "bg-[oklch(0.24_0.008_115)]" : "bg-white")}>
                <div className={cn("h-1.5 w-2/3 rounded-full", dark ? "bg-white/30" : "bg-black/20")} />
                <div className={cn("h-1 w-full rounded-full", dark ? "bg-white/12" : "bg-black/8")} />
                <div className={cn("h-1 w-5/6 rounded-full", dark ? "bg-white/12" : "bg-black/8")} />
                <div className="h-2.5 w-1/3 rounded-sm bg-primary/80" />
            </div>
        </div>
    )
}

function ThemePicker() {
    const { theme, setTheme } = useTheme()
    const isClient = useIsClient()
    return (
        <RadioGroupPrimitive.Root
            value={isClient ? theme : undefined}
            onValueChange={setTheme}
            aria-label="Theme"
            className="grid grid-cols-3 gap-3"
        >
            {THEMES.map((option) => (
                <OptionCard key={option.value} value={option.value} label={option.label} className="overflow-hidden p-0">
                    <div className="aspect-[16/10] overflow-hidden border-b">
                        {option.value === "system" ? (
                            <div className="grid h-full grid-cols-2">
                                <MiniWindow dark={false} />
                                <MiniWindow dark />
                            </div>
                        ) : (
                            <MiniWindow dark={option.value === "dark"} />
                        )}
                    </div>
                    <span className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium">
                        <option.icon className="size-4 text-muted-foreground" />
                        {option.label}
                    </span>
                </OptionCard>
            ))}
        </RadioGroupPrimitive.Root>
    )
}

function AccentPicker({ value }: { value: Preferences["accent"] }) {
    return (
        <RadioGroupPrimitive.Root
            value={value}
            onValueChange={(accent) => updatePreferences({ accent: accent as Preferences["accent"] })}
            aria-label="Accent color"
            className="flex flex-wrap gap-2.5"
        >
            {ACCENTS.map((accent) => (
                <RadioGroupPrimitive.Item
                    key={accent.id}
                    value={accent.id}
                    aria-label={accent.label}
                    title={accent.label}
                    className="group/swatch flex size-9 items-center justify-center rounded-full outline-none ring-offset-2 ring-offset-card transition-transform hover:scale-105 focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=checked]:ring-2 data-[state=checked]:ring-foreground/70"
                    style={{ backgroundColor: accent.swatch }}
                >
                    <CheckIcon className="hidden size-4 text-white drop-shadow group-data-[state=checked]/swatch:block" />
                </RadioGroupPrimitive.Item>
            ))}
        </RadioGroupPrimitive.Root>
    )
}

function FontPicker({ value }: { value: Preferences["font"] }) {
    return (
        <RadioGroupPrimitive.Root
            value={value}
            onValueChange={(font) => updatePreferences({ font: font as Preferences["font"] })}
            aria-label="Font"
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
        >
            {FONTS.map((font) => (
                <OptionCard key={font.id} value={font.id} label={font.label} className="flex items-center gap-3 p-3 pr-9">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-md bg-muted text-xl" style={{ fontFamily: font.family }}>
                        Aa
                    </span>
                    <span className="min-w-0" style={{ fontFamily: font.family }}>
                        <span className="block truncate text-sm font-medium">{font.label}</span>
                        <span className="block truncate text-xs text-muted-foreground">{font.hint}</span>
                    </span>
                </OptionCard>
            ))}
        </RadioGroupPrimitive.Root>
    )
}

/** One choice out of a few, as a row of buttons. Clicking the chosen one again keeps it chosen. */
function Segmented<T extends string>({ label, value, options, onChange }: {
    label: string
    value: T
    options: readonly { id: T; label: string }[]
    onChange: (value: T) => void
}) {
    return (
        <ToggleGroup
            type="single"
            variant="outline"
            spacing={0}
            value={value}
            onValueChange={(next) => { if (next) onChange(next as T) }}
            aria-label={label}
        >
            {options.map((option) => (
                <ToggleGroupItem key={option.id} value={option.id} className="px-3">
                    {option.label}
                </ToggleGroupItem>
            ))}
        </ToggleGroup>
    )
}

/* ---------- Page ---------- */

function Shortcut({ label, keys }: { label: string; keys: string[] }) {
    return (
        <div className="flex items-center justify-between gap-4 px-5 py-3 text-sm">
            <span>{label}</span>
            <KbdGroup>
                {keys.map((key) => <Kbd key={key}>{key}</Kbd>)}
            </KbdGroup>
        </div>
    )
}

export function SettingsView() {
    const preferences = usePreferences()
    const { theme, setTheme } = useTheme()
    const isClient = useIsClient()
    const mod = useIsMac() ? "⌘" : "Ctrl"

    const isDefault = isDefaultPreferences(preferences) && (!isClient || theme === "system")

    const reset = () => {
        const before = { preferences, theme }
        resetPreferences()
        setTheme("system")
        toast.success("Settings are back to their defaults", {
            action: {
                label: "Undo",
                onClick: () => {
                    updatePreferences(before.preferences)
                    if (before.theme) setTheme(before.theme)
                },
            },
        })
    }

    return (
        <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
            <header className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Settings</h1>
                    <p className="mt-1 max-w-xl text-sm text-muted-foreground">
                        Make Clock Work look and work the way you like. Changes apply at once and are saved in this browser.
                    </p>
                </div>
                <Button variant="outline" onClick={reset} disabled={isDefault}>
                    <RotateCcwIcon />Reset to defaults
                </Button>
            </header>

            <Section title="Appearance" description="Theme, color and type.">
                <Setting label="Theme" description="System follows your device's light or dark mode." wide>
                    <ThemePicker />
                </Setting>
                <Setting label="Accent color" description="For buttons, highlights and the current page in the sidebar." wide>
                    <AccentPicker value={preferences.accent} />
                </Setting>
                <Setting label="Font" description="Used for all text in Clock Work." wide>
                    <FontPicker value={preferences.font} />
                </Setting>
                <Setting label="Text size" description="Scales text and spacing together, so layouts keep their shape.">
                    <Segmented
                        label="Text size"
                        value={preferences.textSize}
                        options={TEXT_SIZES}
                        onChange={(textSize) => updatePreferences({ textSize })}
                    />
                </Setting>
            </Section>

            <Section title="Accessibility" description="Comfort when using Clock Work.">
                <Setting
                    label="Reduce motion"
                    htmlFor="reduce-motion"
                    description="Turns off animations and sliding panels. Loading spinners still turn."
                >
                    <Switch
                        id="reduce-motion"
                        checked={preferences.reduceMotion}
                        onCheckedChange={(reduceMotion) => updatePreferences({ reduceMotion })}
                    />
                </Setting>
            </Section>

            <Section title="Workflow editor" description="How the canvas behaves while you build a workflow.">
                <Setting label="Snap to grid" htmlFor="snap-to-grid" description="Nodes you drag line up on a 16px grid.">
                    <Switch
                        id="snap-to-grid"
                        checked={preferences.snapToGrid}
                        onCheckedChange={(snapToGrid) => updatePreferences({ snapToGrid })}
                    />
                </Setting>
                <Setting label="Show minimap" htmlFor="show-minimap" description="A small overview of the whole workflow in the corner.">
                    <Switch
                        id="show-minimap"
                        checked={preferences.minimap}
                        onCheckedChange={(minimap) => updatePreferences({ minimap })}
                    />
                </Setting>
                <Setting label="Canvas background">
                    <Segmented
                        label="Canvas background"
                        value={preferences.canvasBackground}
                        options={CANVAS_BACKGROUNDS}
                        onChange={(canvasBackground) => updatePreferences({ canvasBackground })}
                    />
                </Setting>
            </Section>

            <Section title="Keyboard shortcuts" description="They work anywhere outside a text field.">
                <Shortcut label="Switch between light and dark" keys={["D"]} />
                <Shortcut label="Show or hide the sidebar" keys={[mod, "B"]} />
                <Shortcut label="Add a node (workflow editor)" keys={["N"]} />
                <Shortcut label="Delete the selected nodes (workflow editor)" keys={["Backspace"]} />
            </Section>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed px-5 py-4">
                <p className="text-sm text-muted-foreground">Your name, photo, password and signed-in devices are on your profile.</p>
                <Button variant="outline" size="sm" asChild>
                    <Link href="/profile"><UserRoundIcon />Open profile</Link>
                </Button>
            </div>
        </div>
    )
}
