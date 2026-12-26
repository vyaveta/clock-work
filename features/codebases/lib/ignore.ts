/** Reads a .gitignore: what git leaves out is made by a tool, or private. Pure. */

type Rule = { pattern: RegExp; isKept: boolean; onlyFolders: boolean }

function ruleOf(line: string): Rule | null {
  let text = line.replace(/(?<!\\)\s+$/, "")
  if (!text || text.startsWith("#")) return null
  const isKept = text.startsWith("!")
  if (isKept) text = text.slice(1)
  text = text.replace(/^\\(?=[#!])/, "")
  const onlyFolders = text.endsWith("/")
  if (onlyFolders) text = text.slice(0, -1)
  // With a slash in it, it counts from the top. Without one, it is found at any depth.
  const isFromTop = text.includes("/")
  text = text.replace(/^\//, "")
  if (!text) return null
  let pattern = ""
  for (let index = 0; index < text.length; index++) {
    const char = text[index]
    if (text.startsWith("**/", index)) {
      pattern += "(?:.*/)?"
      index += 2
    } else if (text.startsWith("/**", index) && index + 3 === text.length) {
      pattern += "/.*"
      index += 2
    } else if (char === "*") {
      while (text[index + 1] === "*") index++
      pattern += "[^/]*"
    } else if (char === "?") pattern += "[^/]"
    else if (char === "[") {
      const end = text.indexOf("]", index + 2)
      if (end < 0) pattern += "\\["
      else {
        const inside = text.slice(index + 1, end).replace(/\\/g, "\\\\")
        pattern += `[${inside.replace(/^!/, "^")}]`
        index = end
      }
    } else {
      if (char === "\\" && index + 1 < text.length) index++
      pattern += text[index].replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")
    }
  }
  try {
    return {
      pattern: new RegExp(`^${isFromTop ? "" : "(?:.*/)?"}${pattern}$`),
      isKept,
      onlyFolders,
    }
  } catch {
    return null
  }
}

export type Ignores = (path: string, isFolder: boolean) => boolean

/** Whether git leaves something out, by its path from where the .gitignore is. A folder's path has no slash at its end. */
export function ignoresOf(source: string): Ignores {
  const rules = source.split(/\r?\n/).flatMap((line) => ruleOf(line) ?? [])
  const isIgnored = (path: string, isFolder: boolean) => {
    let ignored = false
    for (const { pattern, isKept, onlyFolders } of rules)
      if ((isFolder || !onlyFolders) && pattern.test(path)) ignored = !isKept
    return ignored
  }
  return (path, isFolder) => {
    const parts = path.split("/")
    for (let count = 1; count < parts.length; count++)
      if (isIgnored(parts.slice(0, count).join("/"), true)) return true
    return isIgnored(path, isFolder)
  }
}
