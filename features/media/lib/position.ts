/** Where a floating box sits, as distances from the bottom right corner, so it stays put when the window grows. */
export type Offset = { right: number; bottom: number }
export type Size = { width: number; height: number }

export const EDGE = 8

/** The nearest position that leaves the whole box on screen. */
export function keepInView(offset: Offset, box: Size, view: Size): Offset {
  const within = (value: number, most: number) =>
    Math.round(Math.min(Math.max(value, EDGE), Math.max(EDGE, most)))
  return {
    right: within(offset.right, view.width - box.width - EDGE),
    bottom: within(offset.bottom, view.height - box.height - EDGE),
  }
}

/** A position saved earlier, or null when there is none worth using. */
export function readOffset(saved: string | null): Offset | null {
  try {
    const value = JSON.parse(saved ?? "") as Partial<Offset> | null
    if (Number.isFinite(value?.right) && Number.isFinite(value?.bottom))
      return { right: value!.right!, bottom: value!.bottom! }
  } catch {
    // Nothing saved, or not ours.
  }
  return null
}
