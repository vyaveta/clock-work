"use client"

import { useSyncExternalStore } from "react"
import { useTheme } from "next-themes"
import { toast } from "sonner"
import { RotateCcwIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DEFAULT_PREFERENCES, type Preferences } from "@/lib/preferences"
import { updatePreferences, usePreferences } from "../hooks/use-preferences"

/** Only some of the preferences, by name. */
const some = (from: Preferences, keys: (keyof Preferences)[]): Partial<Preferences> =>
    Object.fromEntries(keys.map((key) => [key, from[key]]))

/** Puts the settings of one part back to how they started. `withTheme`: light or dark too, which is kept elsewhere. */
export function ResetButton({ keys, withTheme = false }: { keys: (keyof Preferences)[]; withTheme?: boolean }) {
    const preferences = usePreferences()
    const { theme, setTheme } = useTheme()
    // The theme is only known in the browser.
    const isClient = useSyncExternalStore(() => () => {}, () => true, () => false)
    const isDefault = keys.every((key) => preferences[key] === DEFAULT_PREFERENCES[key])
        && (!withTheme || !isClient || theme === "system")

    const reset = () => {
        const before = some(preferences, keys)
        updatePreferences(some(DEFAULT_PREFERENCES, keys))
        if (withTheme) setTheme("system")
        toast.success("These settings are back to their defaults", {
            action: {
                label: "Undo",
                onClick: () => {
                    updatePreferences(before)
                    if (withTheme && theme) setTheme(theme)
                },
            },
        })
    }

    return (
        <Button variant="outline" size="sm" data-pika="ask" onClick={reset} disabled={isDefault}>
            <RotateCcwIcon />Reset to defaults
        </Button>
    )
}
