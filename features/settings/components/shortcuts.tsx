"use client"

import { useSyncExternalStore } from "react"
import { Kbd, KbdGroup } from "@/components/ui/kbd"
import { WhenOpen } from "@/features/sidebar/components/sidebar-context"
import { Section } from "./section"

const noop = () => () => {}
const useIsMac = () => useSyncExternalStore(noop, () => /Mac|iPhone|iPad/.test(navigator.userAgent), () => false)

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

/** Settings, "Keyboard shortcuts". */
export function Shortcuts() {
    const mod = useIsMac() ? "⌘" : "Ctrl"
    return (
        <Section title="Keyboard shortcuts" description="They work anywhere outside a text field.">
            <WhenOpen page="/pika">
                <Shortcut label="Open Pika, and talk to it once it is open" keys={[mod, "K"]} />
            </WhenOpen>
            <Shortcut label="Switch between light and dark" keys={["D"]} />
            <Shortcut label="Show or hide the sidebar" keys={[mod, "B"]} />
            <Shortcut label="Add a node (workflow editor)" keys={["N"]} />
            <Shortcut label="Delete the selected nodes (workflow editor)" keys={["Backspace"]} />
        </Section>
    )
}
