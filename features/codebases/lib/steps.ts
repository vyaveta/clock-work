/** What happens in a request, as a tree that can be read from top to bottom. Pure. */
import type { RequestPath } from "./requests"

export type StepRow = {
  /** Its place in the steps of the request. */
  index: number
  depth: number
  /** For each depth before this one, whether another step follows further down. */
  goesOn: boolean[]
  /** What it uses that stands further up already. */
  also: number[]
}

export function treeOf({
  steps,
  links,
}: Pick<RequestPath, "steps" | "links">): StepRow[] {
  const has = new Set(links.map(([from, to]) => `${from} ${to}`))
  /** The way to the step before. The steps are in the order in which they were reached. */
  const way: number[] = []
  const parents = steps.map((_, index) => {
    while (way.length && !has.has(`${way.at(-1)} ${index}`)) way.pop()
    const parent = way.at(-1) ?? null
    // One that nothing leads to stands on its own.
    if (parent === null) way.length = 0
    way.push(index)
    return parent
  })
  const depths: number[] = []
  for (const [index, parent] of parents.entries())
    depths[index] = parent === null ? 0 : depths[parent] + 1
  const lastChild = new Map<number | null, number>()
  for (const [index, parent] of parents.entries()) lastChild.set(parent, index)
  return steps.map((_, index) => {
    const goesOn: boolean[] = []
    for (let at = index; ; ) {
      const parent = parents[at]
      if (parent === null) break
      goesOn.unshift(lastChild.get(parent) !== at)
      at = parent
    }
    return {
      index,
      depth: depths[index],
      goesOn,
      also: links.flatMap(([from, to]) =>
        from === index && parents[to] !== index && to !== index ? [to] : []
      ),
    }
  })
}

const METHODS: Record<string, string> = {
  PAGE: "Page",
  TRPC: "tRPC",
  ANY: "Any",
  SOCKET: "Socket",
  RUN: "Start",
}
export const methodText = (method: string) => METHODS[method] ?? method

/** The one that says the most about a codebase, to begin with: it goes far, and gets to data or to a service. */
export function mainRequest(requests: RequestPath[]): RequestPath | null {
  const worth = ({ method, steps }: RequestPath) =>
    steps.length +
    (steps.some(({ kind }) => kind === "table") ? 6 : 0) +
    (steps.some(({ kind }) => kind === "service") ? 2 : 0) +
    (/^(?:POST|PUT|PATCH)$/.test(method) ? 3 : 0)
  return requests.reduce<RequestPath | null>(
    (best, one) => (!best || worth(one) > worth(best) ? one : best),
    null
  )
}

/** Those that have every word somewhere in them. */
export function searchRequests(
  requests: RequestPath[],
  words: string
): RequestPath[] {
  const wanted = words.toLowerCase().split(/\s+/).filter(Boolean)
  return requests.filter((request) => {
    const text =
      `${request.method} ${methodText(request.method)} ${request.path}`.toLowerCase()
    return wanted.every((word) => text.includes(word))
  })
}
