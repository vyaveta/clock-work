"use client"

import { useSyncExternalStore } from "react"
import { LEVELS, type Level } from "../types"

/** Whom things are explained to. It is remembered on this device, for every codebase. */

const STORAGE = "codebases-level"
const START: Level = "beginner"

/** For browsers that don't let a page remember anything. */
let unkept: Level | null = null
const listeners = new Set<() => void>()

function read(): Level {
  try {
    const kept = localStorage.getItem(STORAGE)
    return LEVELS.find((level) => level === kept) ?? unkept ?? START
  } catch {
    return unkept ?? START
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  window.addEventListener("storage", listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener("storage", listener)
  }
}

function setLevel(level: Level) {
  unkept = level
  try {
    localStorage.setItem(STORAGE, level)
  } catch {
    // It still counts until the page is closed.
  }
  listeners.forEach((listener) => listener())
}

export const useLevel = () =>
  [useSyncExternalStore(subscribe, read, () => START), setLevel] as const
