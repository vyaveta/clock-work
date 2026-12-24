/**
 * Finding a word among one's own however it is typed: "ren" finds rén,
 * "nihao" finds nǐ hǎo, and "manana" finds mañana.
 */

/** Where the letters of Latin, Greek and Cyrillic with accents are. */
const BLOCKS = [
  [0xc0, 0x24f],
  [0x370, 0x45f],
  [0x1e00, 0x1fff],
]

const ACCENTED = BLOCKS.flatMap(([from, to]) =>
  Array.from({ length: to - from + 1 }, (_, index) =>
    String.fromCharCode(from + index)
  )
)
  .map((letter) => ({ letter, parts: [...letter.normalize("NFD")] }))
  .filter(({ parts }) => parts.length > 1)

/** A letter with the accents it was typed with, and any others: "u" is also ü and ǚ, and "ü" is also ǚ. */
function alike(typed: string): string {
  const [plain, ...marks] = typed.normalize("NFD")
  return ACCENTED.filter(
    ({ parts: [first, ...others] }) =>
      first === plain && marks.every((mark) => others.includes(mark))
  )
    .map(({ letter }) => letter)
    .join("")
}

function either(typed: string, also = ""): string {
  const more = alike(typed) + also
  return more
    ? `[${typed}${more}]`
    : typed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

/** What to look for, as patterns for the database: in the words and their meanings, and in how they are said. */
export function patternsFor(query: string) {
  const words = query
    .normalize("NFC")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => [...word])
  return {
    text: words
      .map((word) => word.map((letter) => either(letter)).join(""))
      .join("\\s+"),
    // Pinyin has a space between its syllables, and v is how ü gets typed.
    reading: words
      .flat()
      .filter((letter) => letter !== "'")
      .map((letter) => either(letter, letter === "v" ? alike("ü") : ""))
      .join("[\\s']?"),
  }
}
