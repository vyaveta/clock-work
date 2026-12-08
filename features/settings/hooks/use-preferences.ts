"use client"

import { useSyncExternalStore } from "react"
import {
    DEFAULT_PREFERENCES,
    PREFERENCES_KEY,
    isDefaultPreferences,
    parsePreferences,
    preferenceAttributes,
    type Preferences,
} from "@/lib/preferences"

const listeners = new Set<() => void>()
let current: Preferences | null = null

function load(): Preferences {
    try {
        return parsePreferences(JSON.parse(localStorage.getItem(PREFERENCES_KEY) ?? "{}"))
    } catch {
        return DEFAULT_PREFERENCES
    }
}

function snapshot() {
    current ??= load()
    return current
}

function apply(preferences: Preferences) {
    const root = document.documentElement
    for (const [name, value] of Object.entries(preferenceAttributes(preferences))) {
        if (value === null) root.removeAttribute(name)
        else root.setAttribute(name, value)
    }
}

function emit() {
    for (const listener of listeners) listener()
}

/** Another tab changed them: follow along. */
function onStorage(event: StorageEvent) {
    if (event.key !== null && event.key !== PREFERENCES_KEY) return
    current = load()
    apply(current)
    emit()
}

function subscribe(listener: () => void) {
    if (!listeners.size) window.addEventListener("storage", onStorage)
    listeners.add(listener)
    return () => {
        listeners.delete(listener)
        if (!listeners.size) window.removeEventListener("storage", onStorage)
    }
}

/** This browser's preferences. The server, and the first render, see the defaults. */
export function usePreferences(): Preferences {
    return useSyncExternalStore(subscribe, snapshot, () => DEFAULT_PREFERENCES)
}

function save(next: Preferences) {
    current = next
    try {
        // Defaults aren't stored, so a browser that was reset is the same as one that never changed anything.
        if (isDefaultPreferences(next)) localStorage.removeItem(PREFERENCES_KEY)
        else localStorage.setItem(PREFERENCES_KEY, JSON.stringify(next))
    } catch {
        // Storage can be full or blocked (some private windows); the change still applies until the page reloads.
    }
    apply(next)
    emit()
}

export function updatePreferences(patch: Partial<Preferences>) {
    save({ ...snapshot(), ...patch })
}

export function resetPreferences() {
    save(DEFAULT_PREFERENCES)
}
