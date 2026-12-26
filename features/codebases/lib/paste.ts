/** Makes files out of a text that someone pasted. Pure. */
import { titleOf } from "./read"

export type Pasted = { path: string; text: string }

const PATH = String.raw`[\w@.$()[\]+~-]+(?:\/[\w@.$()[\]+~-]+)*\.[A-Za-z]\w{0,11}`

/** What the text of a file is, when nothing says how it is called. */
const LOOKS: [name: string, test: (text: string) => boolean][] = [
  ["pasted.php", (text) => /^\s*<\?php/.test(text)],
  ["index.html", (text) => /^\s*(?:<!doctype html|<html)/i.test(text)],
  [
    "schema.prisma",
    (text) => /^model \w+ \{/m.test(text) && /@id\b/.test(text),
  ],
  [
    "schema.sql",
    (text) =>
      /^\s*(?:create|alter)\s+(?:table|type|index)|^\s*(?:select|insert into|with)\s[\s\S]*?\b(?:from|values)\b/im.test(
        text
      ) && !/^\s*(?:import|def|function|const|class|package)\b/m.test(text),
  ],
  [
    "package.json",
    (text) => /^\s*\{[\s\S]*"(?:dependencies|scripts)"\s*:/.test(text),
  ],
  [
    "pasted.json",
    (text) => /^\s*[[{]\s*["{[\]}]/.test(text) && !/;\s*$/m.test(text),
  ],
  [
    "main.go",
    (text) => /^package \w+\s*$/m.test(text) && /\bfunc\b/.test(text),
  ],
  [
    "main.rs",
    (text) =>
      /\bfn \w+\s*(?:<[^>]*>)?\(/.test(text) &&
      /\blet\b|\bimpl\b|\bpub\b|->/.test(text),
  ],
  [
    "pasted.cs",
    (text) =>
      /^using [\w.]+;/m.test(text) || /^namespace [\w.]+\s*[;{]/m.test(text),
  ],
  [
    "main.cpp",
    (text) =>
      /^#include\s*</m.test(text) && /\bstd::|\bclass\b|\bcout\b/.test(text),
  ],
  ["main.c", (text) => /^#include\s*[<"]/m.test(text)],
  [
    "pasted.tsx",
    (text) =>
      /^(?:import|export|const|function)\b/m.test(text) &&
      /<\/[A-Za-z][\w.]*>|\/>/.test(text) &&
      /\breturn\b|=>/.test(text),
  ],
  [
    "pasted.py",
    (text) =>
      /^(?:async )?def \w+\s*\(.*\).*:\s*$|^class \w+.*:\s*$|^from [\w.]+ import |^if __name__/m.test(
        text
      ) && !/^\s*(?:const|let|var)\s/m.test(text),
  ],
  [
    "pasted.rb",
    (text) =>
      /^\s*(?:def |class |module |require ['"])/m.test(text) &&
      /^\s*end\s*$/m.test(text),
  ],
  [
    "pasted.ts",
    (text) =>
      /^\s*(?:import .+ from |import ["']|export |interface \w+|type \w+ =|const |let |var |function |async function |class \w+)|\brequire\(["']|=>/m.test(
        text
      ),
  ],
  ["pasted.sh", (text) => /^#!.*\b(?:ba|z)?sh\b/.test(text)],
]

/** "pub/Shop.java" for "package pub; public class Shop". */
function javaName(text: string): string | null {
  const [, name] =
    /^\s*(?:public |abstract |final )*(?:class|interface|enum|record) (\w+)[^\n:]*\{/m.exec(
      text
    ) ?? []
  return name &&
    (/^import [\w.*]+;$/m.test(text) ||
      /^package [\w.]+;/m.test(text) ||
      /\bpublic static void main\b/.test(text))
    ? `${name}.java`
    : null
}

/** A name for a text, going by what is in it. */
export function guessName(text: string): string {
  const start = text.slice(0, 20_000)
  const code = javaName(start) ?? LOOKS.find(([, test]) => test(start))?.[0]
  const isProse =
    /^#{1,3} \S/m.test(start) &&
    // "# a comment" is no title in a script.
    !/^#!|^\s*(?:def|import|from|class|function|const|export)\s/m.test(
      start.replace(/```[\s\S]*?(?:```|$)/g, "")
    )
  if (isProse) return "README.md"
  return code ?? "README.md"
}

/** The files in a text that tools make out of a whole folder, like Repomix, Gitingest or files-to-prompt. */
function packedFiles(text: string): Pasted[] {
  const found: Pasted[] = []
  for (const [, path, inside] of text.matchAll(
    /<file (?:path|name)="([^"\n]+)"[^>]*>\n?([\s\S]*?)\n?<\/file>/g
  ))
    found.push({ path, text: inside })
  if (found.length) return found

  // A line with the name, between two lines of signs.
  const heads = [
    ...text.matchAll(
      /^[=\-#*]{10,}\n(?:file(?:name|path)?:?\s*)?(\S[^\n]*?)\s*\n[=\-#*]{10,}\n/gim
    ),
  ].filter(([, path]) => new RegExp(`^${PATH}$`).test(path))
  if (heads.length)
    return heads.map(({ 0: whole, 1: path, index }, place) => ({
      path,
      text: text.slice(index + whole.length, heads[place + 1]?.index).trimEnd(),
    }))

  // A name as a heading, and the file in a block of code under it.
  for (const [, path, , , inside] of text.matchAll(
    new RegExp(
      String.raw`^(?:#{1,6}\s+|\*\*)?(?:file(?:name)?:\s*)?[\`*]*(${PATH})[\`*]*:?\s*\n+(([\`~]{3,})[^\n]*)\n([\s\S]*?)\n\3[ \t]*$`,
      "gim"
    )
  ))
    found.push({ path, text: inside })
  return found
}

/** A comment with nothing but a path in it says how the file under it is called. */
const NAMED = new RegExp(
  String.raw`^(?://|#|--|/\*|<!--|;)\s*(file(?:name)?:\s*)?(${PATH})\s*(?:\*/|-->)?\s*$`,
  "gim"
)

function namedFiles(text: string): Pasted[] {
  const heads = [...text.matchAll(NAMED)].filter(
    // "# see login.ts" isn't one, and neither is "// index.js" somewhere in the middle.
    ({ 1: said, 2: path, index }) =>
      said || path.includes("/") || !text.slice(0, index).trim()
  )
  if (!heads.length || text.slice(0, heads[0].index).trim()) return []
  return heads.map(({ 0: whole, 2: path, index }, place) => ({
    path,
    text: text
      .slice(index + whole.length, heads[place + 1]?.index)
      .replace(/^\n+/, "")
      .trimEnd(),
  }))
}

/** The same path twice would be the same file. */
export function apart(files: Pasted[]): Pasted[] {
  const seen = new Map<string, number>()
  return files.map(({ path, text }) => {
    const count = (seen.get(path) ?? 0) + 1
    seen.set(path, count)
    return {
      path: count > 1 ? path.replace(/(\.\w+)?$/, `-${count}$1`) : path,
      text,
    }
  })
}

/** Every file in a pasted text. When it is only one, its name is a guess. */
export function filesFrom(pasted: string): Pasted[] {
  const text = pasted.replace(/\r\n?/g, "\n")
  if (!text.trim()) return []
  const tidy = (path: string) => path.replace(/^(?:\.?\/)+/, "").trim()
  for (const read of [packedFiles, namedFiles]) {
    const files = read(text)
      .map(({ path, text }) => ({ path: tidy(path), text }))
      .filter(({ path, text }) => path && text.trim())
    if (files.length) return apart(files)
  }
  // Copied with the fence around it.
  const [, inside] =
    /^\s*(?:```|~~~)[^\n]*\n([\s\S]*?)\n(?:```|~~~)\s*$/.exec(text) ?? []
  const own = inside && !/^(?:```|~~~)/m.test(inside) ? inside : text
  return [{ path: guessName(own), text: own }]
}

/** What to call a project that was pasted or picked file by file. */
export function projectName(files: Pasted[]): string {
  const settings = files.find(({ path }) => /(?:^|\/)package\.json$/.test(path))
  const [, name] =
    /"name"\s*:\s*"([^"\n]{1,80})"/.exec(settings?.text ?? "") ?? []
  if (name) return name.replace(/^@[^/]+\//, "")
  const readme = files.find(({ path }) =>
    /(?:^|\/)readme(?:\.\w+)?$/i.test(path)
  )
  const title = readme ? titleOf(readme.text) : ""
  if (title) return title
  const [first] = files
  return files.length === 1 &&
    first &&
    !/^(?:pasted|main|index)\./.test(first.path)
    ? first.path.slice(first.path.lastIndexOf("/") + 1)
    : "My code"
}
