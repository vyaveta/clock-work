/** Decides where the boxes of a diagram go. Pure. */

export type Size = { id: string; width: number; height: number }
export type Link = { from: string; to: string; weight: number }
export type Point = { x: number; y: number }
export type Layout = {
  places: Map<string, Point>
  width: number
  height: number
}

const GAP = { x: 40, y: 80 }

/**
 * An order in which most arrows point forward: what only uses others comes first, what is only used comes last.
 * In a circle, the one that uses more than it is used goes first.
 */
export function orderOf(ids: string[], links: Link[]): string[] {
  const left = new Set(ids)
  const start: string[] = []
  const end: string[] = []
  const sum = (id: string, from: "from" | "to") => {
    const other = from === "from" ? "to" : "from"
    return links.reduce(
      (total, link) =>
        link[from] === id && link[other] !== id && left.has(link[other])
          ? total + link.weight
          : total,
      0
    )
  }
  while (left.size) {
    const all = [...left].map((id) => ({
      id,
      out: sum(id, "from"),
      in: sum(id, "to"),
    }))
    const source = all.find((one) => !one.in)
    const sink = all.findLast((one) => !one.out)
    const next =
      source ??
      sink ??
      all.reduce((best, one) =>
        one.out - one.in > best.out - best.in ? one : best
      )
    left.delete(next.id)
    if (next === source || next !== sink) start.push(next.id)
    else end.unshift(next.id)
  }
  return [...start, ...end]
}

/** Puts boxes into rows, so that arrows point down, and no row is wider than `most` boxes. */
export function rowsOf(ids: string[], links: Link[], most: number): string[][] {
  if (!ids.length) return []
  const order = orderOf(ids, links)
  const at = new Map(order.map((id, index) => [id, index]))
  let used = links
    .filter(
      ({ from, to }) =>
        at.has(from) && at.has(to) && at.get(from)! < at.get(to)!
    )
    .sort((a, b) => a.weight - b.weight)
  const ranksWith = (used: Link[]) => {
    const ranks = new Map(ids.map((id) => [id, 0]))
    for (const id of order)
      for (const { from, to } of used)
        if (from === id)
          ranks.set(to, Math.max(ranks.get(to)!, ranks.get(id)! + 1))
    return ranks
  }
  // Where nearly everything uses everything, only the strongest arrows say what is above what.
  const enough = Math.ceil(ids.length / most) + 2
  let ranks = ranksWith(used)
  while (Math.max(...ranks.values()) + 1 > enough && used.length) {
    used = used.slice(Math.max(1, Math.floor(used.length / 6)))
    ranks = ranksWith(used)
  }
  const rows: string[][] = []
  for (const id of order) (rows[ranks.get(id)!] ??= []).push(id)
  return inPlace(
    rows.flatMap((row) => {
      const count = Math.ceil(row.length / most)
      // Rows of about the same length, and not a full one with a single box under it.
      const size = Math.ceil(row.length / count)
      return Array.from({ length: count }, (_, index) =>
        row.slice(index * size, (index + 1) * size)
      )
    }),
    links
  )
}

/** Puts each box near those it has arrows with, so that few of them cross. */
function inPlace(rows: string[][], links: Link[]): string[][] {
  const near = new Map<string, { id: string; weight: number }[]>()
  const add = (id: string, other: string, weight: number) =>
    near.set(id, [...(near.get(id) ?? []), { id: other, weight }])
  for (const { from, to, weight } of links) {
    add(from, to, weight)
    add(to, from, weight)
  }
  const middle = (row: string[], index: number) => index - (row.length - 1) / 2
  let sorted = rows.map((row) => [...row])
  for (let round = 0; round < 6; round++) {
    const places = new Map(
      sorted.flatMap((row) =>
        row.map((id, index) => [id, middle(row, index)] as const)
      )
    )
    const down = round % 2 === 0
    const next = [...sorted]
    for (let step = 0; step < next.length; step++) {
      const index = down ? step : next.length - 1 - step
      const row = next[index]
      const pull = new Map(
        row.map((id) => {
          const others = (near.get(id) ?? []).filter(
            (one) => !row.includes(one.id) && places.has(one.id)
          )
          const total = others.reduce(
            (sum, { weight }) => sum + Math.sqrt(weight),
            0
          )
          return [
            id,
            total
              ? others.reduce(
                  (sum, one) =>
                    sum + places.get(one.id)! * Math.sqrt(one.weight),
                  0
                ) / total
              : places.get(id)!,
          ]
        })
      )
      next[index] = [...row].sort(
        (a, b) => pull.get(a)! - pull.get(b)! || row.indexOf(a) - row.indexOf(b)
      )
      for (const [place, id] of next[index].entries())
        places.set(id, middle(next[index], place))
    }
    sorted = next
  }
  return sorted
}

/** Places rows under each other, each one in the middle. */
export function placeRows(
  rows: string[][],
  sizes: Map<string, Size>,
  gap = GAP
): Layout {
  const widths = rows.map((row) =>
    row.reduce((sum, id) => sum + sizes.get(id)!.width + gap.x, -gap.x)
  )
  const width = Math.max(0, ...widths)
  const places = new Map<string, Point>()
  let y = 0
  for (const [index, row] of rows.entries()) {
    let x = (width - widths[index]) / 2
    let height = 0
    for (const id of row) {
      const size = sizes.get(id)!
      places.set(id, { x: Math.round(x), y })
      x += size.width + gap.x
      height = Math.max(height, size.height)
    }
    if (row.length) y += height + gap.y
  }
  return { places, width, height: Math.max(0, y - gap.y) }
}

/** The strongest arrows, but at least one for every box that has any. */
export function strongest<T extends Link>(links: T[], most: number): T[] {
  if (links.length <= most) return links
  const sorted = [...links].sort((a, b) => b.weight - a.weight)
  const kept = new Set<T>()
  const seen = new Set<string>()
  for (const link of sorted)
    if (!seen.has(link.from) || !seen.has(link.to)) {
      kept.add(link)
      seen.add(link.from).add(link.to)
    }
  for (const link of sorted) if (kept.size < most) kept.add(link)
  return links.filter((link) => kept.has(link))
}

/**
 * Places boxes of very different heights, like tables, in columns: those that belong together near each other, and the
 * one that most others need in the middle.
 */
export function placeColumns(
  sizes: Size[],
  links: Pick<Link, "from" | "to">[],
  most: number,
  gap = { x: 90, y: 44 }
): Layout {
  const byId = new Map(sizes.map((size) => [size.id, size]))
  const near = new Map(sizes.map(({ id }) => [id, new Set<string>()]))
  for (const { from, to } of links)
    if (from !== to && near.has(from) && near.has(to)) {
      near.get(from)!.add(to)
      near.get(to)!.add(from)
    }
  const degree = (id: string) => near.get(id)!.size
  const order: string[] = []
  const seen = new Set<string>()
  const byDegree = [...sizes].sort((a, b) => degree(b.id) - degree(a.id))
  for (const { id } of byDegree) {
    if (seen.has(id)) continue
    seen.add(id)
    const queue = [id]
    for (let next = queue.shift(); next; next = queue.shift()) {
      order.push(next)
      for (const other of [...near.get(next)!].sort(
        (a, b) => degree(b) - degree(a)
      ))
        if (!seen.has(other)) {
          seen.add(other)
          queue.push(other)
        }
    }
  }
  const total = sizes.reduce((sum, { height }) => sum + height + gap.y, 0)
  const widest = Math.max(0, ...sizes.map(({ width }) => width))
  // About as wide as it is high.
  const count = Math.max(
    1,
    Math.min(
      most,
      sizes.length,
      Math.round(Math.sqrt((total * 1.5) / (widest + gap.x || 1)))
    )
  )
  const heights = Array.from({ length: count }, () => 0)
  const middle = (count - 1) / 2
  const places = new Map<string, Point>()
  for (const id of order) {
    const shortest = Math.min(...heights)
    // Among the columns with about as much room, the one closest to the middle.
    const column = heights
      .map((height, index) => ({ height, index }))
      .filter(({ height }) => height <= shortest + 60)
      .sort(
        (a, b) => Math.abs(a.index - middle) - Math.abs(b.index - middle)
      )[0].index
    places.set(id, { x: column * (widest + gap.x), y: heights[column] })
    heights[column] += byId.get(id)!.height + gap.y
  }
  return {
    places,
    width: count * (widest + gap.x) - gap.x,
    height: Math.max(0, ...heights) - gap.y,
  }
}
