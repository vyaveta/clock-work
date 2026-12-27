"use client"

import { useEffect, useSyncExternalStore } from "react"
import { useRouter } from "next/navigation"
import { useTheme } from "next-themes"
import { RadioGroup as RadioGroupPrimitive } from "radix-ui"
import { CheckIcon, LaptopIcon, MoonIcon, SunIcon } from "lucide-react"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"
import { ACCENTS, FONTS, TEXT_SIZES, type Preferences } from "@/lib/preferences"
import { updatePreferences, usePreferences } from "../hooks/use-preferences"
import { OLD_ADDRESSES } from "../parts"
import { ResetButton } from "./reset-button"
import { OptionCard, Section, Segmented, Setting } from "./section"

const noop = () => () => {}
/** False on the server and during hydration, true after: for values only the browser knows. */
const useIsClient = () => useSyncExternalStore(noop, () => true, () => false)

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

/** Settings, "Appearance": how the app looks in this browser. */
export function AppearanceSettings() {
    const preferences = usePreferences()
    const router = useRouter()
    useEffect(() => {
        const moved = OLD_ADDRESSES[window.location.hash]
        if (moved) router.replace(moved)
    }, [router])

    return (
        // Pika can change what is only kept in this browser without asking first.
        <div data-pika="free" className="space-y-6">
            <Section
                title="Appearance"
                description="Theme, color and type. Saved in this browser."
                action={<ResetButton keys={["accent", "font", "textSize", "reduceMotion"]} withTheme />}
            >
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
        </div>
    )
}
