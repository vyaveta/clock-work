"use client"

import { Switch } from "@/components/ui/switch"
import { CANVAS_BACKGROUNDS } from "@/lib/preferences"
import { updatePreferences, usePreferences } from "../hooks/use-preferences"
import { ResetButton } from "./reset-button"
import { Section, Segmented, Setting } from "./section"

/** Settings, "Workflow editor". */
export function EditorSettings() {
    const preferences = usePreferences()
    return (
        <div data-pika="free">
            <Section
                title="Workflow editor"
                description="How the canvas behaves while you build a workflow. Saved in this browser."
                action={<ResetButton keys={["snapToGrid", "minimap", "canvasBackground"]} />}
            >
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
        </div>
    )
}
