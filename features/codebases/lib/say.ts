/** Numbers in words, as the pages say them. Pure. */

const number = (count: number) => count.toLocaleString("en")

/** "1 file", "1,200 files". */
export const counted = (count: number, word: string) =>
  `${number(count)} ${word}${count === 1 ? "" : "s"}`

export const filesText = (count: number) => counted(count, "file")

/** Rounded, because it is a guess: "about 4,000 tokens". */
export function tokensText(tokens: number): string {
  const step = tokens < 2000 ? 100 : tokens < 20_000 ? 500 : 1000
  return `about ${number(Math.max(100, Math.round(tokens / step) * step))} tokens`
}
