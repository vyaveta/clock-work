"use client"

import { createContext, useContext } from "react"

/**
 * True inside a read-only canvas, like a public workflow's page. Steps there show what they do,
 * but can't be opened, edited or deleted, and don't listen for live run status.
 */
export const CanvasPreviewContext = createContext(false)

export const useCanvasPreview = () => useContext(CanvasPreviewContext)
