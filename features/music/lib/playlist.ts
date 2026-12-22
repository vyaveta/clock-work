/** The order a list of `count` tracks is played in: as listed, or mixed with the one playing first. */
export function playOrder(
  count: number,
  first: number,
  shuffle: boolean,
  random: () => number = Math.random
) {
  const order = Array.from({ length: count }, (_, index) => index)
  if (!shuffle) return order
  const rest = order.filter((index) => index !== first)
  for (let at = rest.length - 1; at > 0; at--) {
    const other = Math.floor(random() * (at + 1))
    ;[rest[at], rest[other]] = [rest[other], rest[at]]
  }
  return [first, ...rest]
}

/** The track `delta` places along from `current`, going round at either end. */
export function stepIn(order: number[], current: number, delta: number) {
  if (!order.length) return current
  const at = Math.max(0, order.indexOf(current))
  return order[(((at + delta) % order.length) + order.length) % order.length]
}
