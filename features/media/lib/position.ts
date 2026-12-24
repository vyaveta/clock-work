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

/**
 * Where a box was put: measured from the top or the bottom of the screen. One near the top opens downwards and stays
 * where it is when it gets smaller again, one near the bottom upwards.
 */
export type Place = Offset | { right: number; top: number }

export const toOffset = (place: Place, box: Size, view: Size): Offset =>
  "top" in place
    ? { right: place.right, bottom: view.height - box.height - place.top }
    : place

/** The same position, from whichever of the two is nearer. */
export function toPlace({ right, bottom }: Offset, box: Size, view: Size): Place {
  const top = view.height - box.height - bottom
  return top < bottom ? { right, top } : { right, bottom }
}

/** A position saved earlier, or null when there is none worth using. */
export function readPlace(saved: string | null): Place | null {
  try {
    const value = JSON.parse(saved ?? "") as Record<string, unknown> | null
    const { right, top, bottom } = value ?? {}
    if (typeof right !== "number") return null
    if (typeof top === "number") return { right, top }
    if (typeof bottom === "number") return { right, bottom }
  } catch {
    // Nothing saved, or not ours.
  }
  return null
}
