/**
 * Finds the tables of a database where they are written down: in SQL, in a Prisma schema, and in the classes and
 * objects of the common libraries. Pure.
 */
import { MOST, type Field, type Table } from "./facts"
import { endingOf } from "./language"
import { lineAt, lineStarts, maskCode, textAt } from "./mask"

type Links = Table["links"]

const bare = (name: string) =>
  name
    .replace(/["'`[\]\s]/g, "")
    .split(".")
    .at(-1) ?? ""

/** Where the bracket that opens at `at` closes. */
function closing(code: string, at: number): number {
  let depth = 0
  for (let index = at; index < code.length; index++) {
    const char = code[index]
    if (char === "(" || char === "[" || char === "{") depth++
    else if (char === ")" || char === "]" || char === "}")
      if (!--depth) return index
  }
  return code.length
}

/** What is between the commas of a list, with where each part starts in it. */
function partsOf(text: string): { text: string; at: number }[] {
  const parts: { text: string; at: number }[] = []
  let depth = 0
  let from = 0
  const add = (to: number) => {
    const part = text.slice(from, to)
    if (part.trim())
      parts.push({ text: part.trim(), at: from + part.search(/\S/) })
    from = to + 1
  }
  for (let index = 0; index < text.length; index++) {
    const char = text[index]
    if ("([{".includes(char)) depth++
    else if (")]}".includes(char)) depth--
    else if (char === "," && !depth) add(index)
  }
  add(text.length)
  return parts
}

const tableOf = (
  name: string,
  line: number,
  fields: Field[],
  links: Links,
  more: Pick<Table, "also" | "change"> = {}
): Table => ({
  name,
  line,
  fields: fields.slice(0, MOST.fields),
  links: links.slice(0, MOST.fields),
  ...(more.also && more.also !== name ? { also: more.also } : {}),
  ...(more.change ? { change: more.change } : {}),
})

/* SQL */

const NAME = String.raw`(?:["\`[]?[\w$]+["\`\]]?\s*\.\s*)?["\`[]?[\w$]+["\`\]]?`
const CREATE = new RegExp(
  String.raw`\bcreate\s+(?:(?:global|local|temp|temporary|unlogged|external)\s+)*table\s+(?:if\s+not\s+exists\s+)?(${NAME})\s*\(`,
  "gi"
)
const ALTER = new RegExp(
  String.raw`\balter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(${NAME})\s+(add\b[^;]*)`,
  "gi"
)
const DROP = new RegExp(
  String.raw`\bdrop\s+table\s+(?:if\s+exists\s+)?(${NAME})`,
  "gi"
)
const REFERENCES = new RegExp(String.raw`\breferences\s+(${NAME})`, "i")
const RULE =
  /^(?:constraint|primary\s+key|foreign\s+key|unique|check|key|index|exclude|like|fulltext|spatial|period)\b/i
/** What can follow the type of a column. */
const AFTER_TYPE =
  /\s+(?:not|null|default|primary|references|unique|check|generated|collate|constraint|auto_increment|autoincrement|comment|on|identity|as|encode|sortkey|distkey)\b[\s\S]*$/i

function columnsIn(parts: string[]): { fields: Field[]; links: Links } {
  const fields: Field[] = []
  const links: Links = []
  for (const part of parts) {
    const text = part.replace(/\s+/g, " ").trim()
    if (RULE.test(text)) {
      const to = REFERENCES.exec(text)?.[1]
      const own = /(?:foreign|primary) key\s*(?:\w+\s*)?\(([^)]*)\)/i.exec(text)
      const names = own?.[1].split(",").map(bare) ?? []
      if (to && names[0]) links.push({ field: names.join(", "), to: bare(to) })
      else if (/primary key/i.test(text))
        for (const field of fields)
          if (names.includes(field.name)) field.key = true
      continue
    }
    const [, name, type = ""] =
      /^(["`[]?[\w$]+["`\]]?)\s*(.*)$/.exec(text) ?? []
    if (!name) continue
    const field: Field = {
      name: bare(name),
      type: ` ${type}`
        .replace(AFTER_TYPE, "")
        .trim()
        .toLowerCase()
        .slice(0, 40),
    }
    if (/\bprimary key\b/i.test(type)) field.key = true
    fields.push(field)
    const to = REFERENCES.exec(type)?.[1]
    if (to) links.push({ field: field.name, to: bare(to) })
  }
  return { fields, links }
}

function sqlTables(code: string, starts: number[]): Table[] {
  const found: { at: number; table: Table }[] = []
  const add = (
    at: number,
    name: string,
    parts: string[],
    change?: Table["change"]
  ) => {
    const { fields, links } = columnsIn(parts)
    if (change || fields.length)
      found.push({
        at,
        table: tableOf(bare(name), lineAt(starts, at), fields, links, {
          change,
        }),
      })
  }
  for (const match of code.matchAll(CREATE)) {
    const open = match.index + match[0].length - 1
    const body = code.slice(open + 1, closing(code, open))
    add(
      match.index,
      match[1],
      partsOf(body).map(({ text }) => text)
    )
  }
  for (const { index, 1: name, 2: change } of code.matchAll(ALTER))
    add(
      index,
      name,
      partsOf(change).flatMap(({ text }) => {
        const rest = text.replace(/^add\s+/i, "")
        // Anything else that is done to it, like "alter column", changes no more than a detail.
        return rest === text
          ? []
          : [rest.replace(/^(?:column\s+)?(?:if\s+not\s+exists\s+)?/i, "")]
      }),
      "more"
    )
  for (const { index, 1: name } of code.matchAll(DROP))
    add(index, name, [], "gone")
  return found.sort((a, b) => a.at - b.at).map(({ table }) => table)
}

/* Prisma */

function prismaTables(code: string, source: string, starts: number[]): Table[] {
  const models = [...code.matchAll(/^[ \t]*(?:model|view)\s+(\w+)\s*\{/gm)]
  const names = new Set(models.map(([, name]) => name))
  return models.map((match) => {
    const open = match.index + match[0].length - 1
    const end = closing(code, open)
    const fields: Field[] = []
    const links: Links = []
    let at = open + 1
    let also: string | undefined
    for (const line of code.slice(at, end).split("\n")) {
      const from = at
      at += line.length + 1
      const map = /^\s*@@map\(\s*(?:name:\s*)?"/.exec(line)
      if (map) also = textAt(source, from + map[0].length - 1)
      const keys = /^\s*@@id\(\s*(?:fields:\s*)?\[([^\]]*)\]/.exec(line)?.[1]
      if (keys)
        for (const field of fields)
          if (keys.split(",").some((key) => key.trim() === field.name))
            field.key = true
      const [, name, type, list, rest = ""] =
        /^\s*(\w+)\s+(\w+)(\[\]|\?)?(.*)$/.exec(line) ?? []
      if (!name) continue
      if (names.has(type)) {
        const own = /@relation\([^)]*\bfields:\s*\[([^\]]*)\]/.exec(rest)?.[1]
        if (own)
          links.push({ field: own.replace(/\s+/g, " ").trim(), to: type })
        else if (list === "[]")
          links.push({ field: name, to: type, many: true })
        continue
      }
      fields.push({
        name,
        type: `${type}${list ?? ""}`,
        ...(/@id\b/.test(rest) ? { key: true as const } : {}),
      })
    }
    return tableOf(match[1], lineAt(starts, match.index), fields, links, {
      also,
    })
  })
}

/* JavaScript and TypeScript */

type Js = { code: string; source: string; starts: number[] }

/** The entries of an object that opens at `open`: `name: value`. */
function entriesAt({ code }: Js, open: number) {
  return partsOf(code.slice(open + 1, closing(code, open))).flatMap(
    ({ text, at }) => {
      const head = /^["'`]?\s*([\w$]+)\s*["'`]?\s*:\s*/.exec(text)
      return head
        ? [
            {
              name: head[1],
              value: text.slice(head[0].length),
              /** Where the value is in the file. */
              at: open + 1 + at + head[0].length,
            },
          ]
        : []
    }
  )
}

function drizzleTables(js: Js): Table[] {
  const { code, source, starts } = js
  return [
    ...code.matchAll(
      /(?:const|let|var)\s+([\w$]+)\s*=\s*(?:[\w$]+\.)?(?:(?:pg|mysql|sqlite|singlestore|mssql)Table|createTable|table)\s*\(\s*["'`][^"'`]*["'`]\s*,\s*(?:\(\s*\w+\s*\)\s*=>\s*\(\s*)?\{/g
    ),
  ].map((match) => {
    const links: Links = []
    const open = match.index + match[0].length - 1
    const fields = entriesAt(js, open).map(({ name, value }): Field => {
      const to =
        /\.references\(\s*(?:\(\s*\)\s*(?::\s*\w+\s*)?=>\s*)?([\w$]+)\./.exec(
          value
        )
      if (to) links.push({ field: name, to: to[1] })
      return {
        name,
        type: /^(?:\w+\.)?(\w+)\s*\(/.exec(value)?.[1] ?? "",
        ...(/\.primaryKey\(/.test(value) ? { key: true as const } : {}),
      }
    })
    const quote = match.index + match[0].search(/["'`]/)
    return tableOf(
      textAt(source, quote),
      lineAt(starts, match.index),
      fields,
      links,
      { also: match[1] }
    )
  })
}

function mongooseTables(js: Js): Table[] {
  const { code, source, starts } = js
  const models = new Map<string, string>()
  for (const match of code.matchAll(
    /(?<![\w$])(?:mongoose\s*\.\s*)?model\s*(?:<[^()]*>)?\(\s*["'`][^"'`]*["'`]\s*,\s*([\w$]+)/g
  ))
    models.set(match[1], textAt(source, match.index + match[0].search(/["'`]/)))
  return [
    ...code.matchAll(
      /(?:const|let|var)\s+([\w$]+)\s*(?::[^=\n]+)?=\s*new\s+(?:mongoose\s*\.\s*)?Schema\s*(?:<[^()]*>)?\(\s*\{/g
    ),
  ].map((match) => {
    const links: Links = []
    const fields = entriesAt(js, match.index + match[0].length - 1).map(
      ({ name, value, at }): Field => {
        const ref = /\bref\s*:\s*["'`]/.exec(value)
        const isList = value.startsWith("[")
        if (ref)
          links.push({
            field: name,
            to: textAt(source, at + ref.index + ref[0].length - 1),
            ...(isList ? { many: true as const } : {}),
          })
        const type =
          /\btype\s*:\s*\[?\s*([\w.$]+)/.exec(value)?.[1] ??
          /^\[?\s*([\w.$]+)/.exec(value)?.[1] ??
          "object"
        return { name, type: `${type.split(".").at(-1)}${isList ? "[]" : ""}` }
      }
    )
    const plain = match[1].replace(/Schema$/i, "") || match[1]
    return tableOf(
      models.get(match[1]) ?? plain[0].toUpperCase() + plain.slice(1),
      lineAt(starts, match.index),
      [{ name: "_id", type: "ObjectId", key: true }, ...fields],
      links
    )
  })
}

/** Classes with "@Entity", as TypeORM and MikroORM have them. */
function entityTables({ code, source, starts }: Js): Table[] {
  return [
    ...code.matchAll(
      /@Entity\s*\((\s*["'`])?[^)]*\)\s*(?:@\w+\s*\([^)]*\)\s*)*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+(\w+)[^{]*\{/g
    ),
  ].map((match) => {
    const open = match.index + match[0].length - 1
    const body = code.slice(open, closing(code, open))
    const fields: Field[] = []
    const links: Links = []
    for (const [, mark, inside, name, type] of body.matchAll(
      /@(Primary\w*|\w*Column|Property|Enum|ManyToOne|OneToMany|OneToOne|ManyToMany)\s*\(((?:[^()]|\((?:[^()]|\([^()]*\))*\))*)\)\s*(?:@\w+\s*\((?:[^()]|\([^()]*\))*\)\s*)*(?:(?:public|private|protected|readonly)\s+)*(\w+)\s*[?!]?\s*:\s*([\w$.<>[\]]+)/g
    )) {
      if (mark === "JoinColumn") continue
      if (/^(?:Many|One)To/.test(mark)) {
        const to = /=>\s*(\w+)/.exec(inside)?.[1]
        if (to && mark !== "OneToMany")
          links.push({
            field: name,
            to,
            ...(mark === "ManyToMany" ? { many: true as const } : {}),
          })
      } else
        fields.push({
          name,
          type,
          ...(mark.startsWith("Primary") ? { key: true as const } : {}),
        })
    }
    const called = match[1]
      ? textAt(
          source,
          match.index + match[0].indexOf(match[1]) + match[1].length - 1
        )
      : undefined
    return tableOf(match[2], lineAt(starts, match.index), fields, links, {
      also: called,
    })
  })
}

/* Python */

function pythonTables({ code, source, starts }: Js): Table[] {
  const lines = code.split("\n")
  const tables: Table[] = []
  for (const [index, line] of lines.entries()) {
    const [, name, bases] = /^class\s+(\w+)\s*\(([^)]*)\)\s*:/.exec(line) ?? []
    if (!name) continue
    let end = index + 1
    while (end < lines.length && !/^\S/.test(lines[end])) end++
    const start = starts[index]
    const body = code.slice(start, starts[end] ?? code.length)
    const string = (pattern: RegExp) => {
      const match = pattern.exec(body)
      return match
        ? textAt(source, start + match.index + match[0].length - 1)
        : undefined
    }
    const isDjango = /\bmodels\.\w*Model\b|\bAbstract(?:Base)?User\b/.test(
      bases
    )
    const called = string(
      /^\s+(?:__tablename__|db_table)\s*(?::[^=\n]+)?=\s*["']/m
    )
    const isModel =
      /\bSQLModel\b/.test(bases) && /\btable\s*=\s*True\b/.test(bases)
    if (!isDjango && !isModel && !(called && /Column\(|column\(/.test(body)))
      continue
    // One that others are made from has no table.
    if (/^\s+abstract\s*=\s*True/m.test(body)) continue
    const fields: Field[] = []
    const links: Links = []
    for (const match of body.matchAll(
      /^[ \t]+(\w+)[ \t]*(?::[ \t]*([^\n=]+?))?[ \t]*=[ \t]*(?:\w+\.)?(\w+)\(/gm
    )) {
      const [whole, field, typed, made] = match
      const from = match.index + whole.length - 1
      const inside = body.slice(from, closing(body, from))
      const target = (pattern: RegExp) => {
        const found = pattern.exec(inside)
        if (!found) return undefined
        const quote = /["']$/.test(found[0])
          ? textAt(source, start + from + found.index + found[0].length - 1)
          : found[1]
        return quote
      }
      if (isDjango) {
        if (!/Field$|^ForeignKey$/.test(made)) continue
        if (/^(?:ForeignKey|OneToOneField|ManyToManyField)$/.test(made)) {
          const to = target(/^\(\s*(?:to\s*=\s*)?(?:["']|([\w.]+))/)
          if (to)
            links.push({
              field,
              to:
                to === "self"
                  ? name
                  : (to.split(".").at(-1) ?? to).replace(
                      "AUTH_USER_MODEL",
                      "User"
                    ),
              ...(made === "ManyToManyField" ? { many: true as const } : {}),
            })
          if (made === "ManyToManyField") continue
        }
        fields.push({
          name: field,
          type: made.replace(/Field$/, ""),
          ...(/\bprimary_key\s*=\s*True/.test(inside)
            ? { key: true as const }
            : {}),
        })
        continue
      }
      if (!/^(?:Column|mapped_column|Field)$/.test(made)) continue
      const to = target(/(?:ForeignKey\(|foreign_key\s*=)\s*["']/)
      if (to) links.push({ field, to: to.split(".").at(-2) ?? to })
      fields.push({
        name: field,
        type:
          typed?.replace(/^Mapped\[(.*)\]$/, "$1").trim() ??
          /^\(\s*(?:["'][^"']*["']\s*,\s*)?(?:\w+\.)?(\w+)/.exec(inside)?.[1] ??
          "",
        ...(/\bprimary_key\s*=\s*True/.test(inside)
          ? { key: true as const }
          : {}),
      })
    }
    if (isDjango && !fields.some(({ key }) => key))
      fields.unshift({ name: "id", type: "Auto", key: true })
    if (fields.length)
      tables.push(tableOf(name, index + 1, fields, links, { also: called }))
  }
  return tables
}

/* Rails and Java */

function railsTables(source: string, starts: number[]): Table[] {
  const tables = [
    ...source.matchAll(
      /create_table\s+[:"'](\w+)["']?[^\n]*do\s*\|(\w+)\|([\s\S]*?)\n\s*end\b/g
    ),
  ].map(({ index, 1: name, 3: body }) => {
    const links: Links = []
    const fields = [
      ...body.matchAll(/^\s*\w+\.(\w+)\s+[:"'](\w+)["']?/gm),
    ].flatMap(([, type, field]): Field[] => {
      if (type === "index" || type === "check_constraint") return []
      const refers = type === "references" || type === "belongs_to"
      if (refers) links.push({ field: `${field}_id`, to: `${field}s` })
      return [{ name: refers ? `${field}_id` : field, type }]
    })
    return tableOf(
      name,
      lineAt(starts, index),
      [{ name: "id", type: "bigint", key: true }, ...fields],
      links
    )
  })
  for (const { index, 1: from, 2: to, 3: rest } of source.matchAll(
    /add_foreign_key\s+[:"'](\w+)["']?\s*,\s*[:"'](\w+)["']?([^\n]*)/g
  ))
    tables.push(
      tableOf(
        from,
        lineAt(starts, index),
        [],
        [
          {
            field:
              /column:\s*[:"'](\w+)/.exec(rest)?.[1] ??
              `${to.replace(/s$/, "")}_id`,
            to,
          },
        ],
        { change: "more" }
      )
    )
  return tables
}

function javaTables({ code, source, starts }: Js): Table[] {
  return [
    ...code.matchAll(/@Entity\b[\s\S]{0,400}?\bclass\s+(\w+)[^{]*\{/g),
  ].map((match) => {
    const open = match.index + match[0].length - 1
    const body = code.slice(open, closing(code, open))
    const links: Links = []
    const fields = [
      ...body.matchAll(
        /((?:@\w+\s*(?:\((?:[^()]|\([^()]*\))*\))?\s*)*)(?:private|protected|public|val|var)\s+(?:final\s+|lateinit\s+var\s+)?(?:(\w+)\s*:\s*([\w<>?]+)|([\w<>[\]?]+)\s+(\w+)\s*(?==|;))/g
      ),
    ].flatMap(([, marks, kotlin, kotlinType, javaType, java]): Field[] => {
      const name = kotlin ?? java
      const type = (kotlinType ?? javaType ?? "").replace(/\?$/, "")
      if (/@(?:Transient|OneToMany)\b/.test(marks)) return []
      if (/@(?:ManyToOne|OneToOne|ManyToMany)\b/.test(marks)) {
        const many = /@ManyToMany\b/.test(marks)
        links.push({
          field: name,
          to: /<(\w+)>/.exec(type)?.[1] ?? type,
          ...(many ? { many: true as const } : {}),
        })
        if (many) return []
      }
      return [
        { name, type, ...(/@Id\b/.test(marks) ? { key: true as const } : {}) },
      ]
    })
    const called = /@Table\s*\([^)]*?\bname\s*=\s*"/.exec(match[0])
    return tableOf(match[1], lineAt(starts, match.index), fields, links, {
      also: called
        ? textAt(source, match.index + called.index + called[0].length - 1)
        : undefined,
    })
  })
}

/** SQL in code often takes the name of a table from a constant: "create table ${USERS} (". */
function tablesInText(source: string): Table[] {
  if (!/\bcreate\s+table\b/i.test(source)) return []
  const values = new Map<string, string>()
  for (const match of source.matchAll(
    /(?:^|\n)[^\S\n]*(?:export\s+)?(?:(?:const|let|var|static|final|readonly|private|public)\s+)*([A-Za-z_]\w*)\s*(?::\s*\w+\s*)?=\s*f?["'`]/g
  )) {
    const text = bare(textAt(source, match.index + match[0].length - 1))
    if (/^[A-Za-z_]\w*$/.test(text) && !values.has(match[1]))
      values.set(match[1], text)
  }
  const names = new Map<string, string>()
  const plain = source.replace(/\$?\{\s*(\w+)\s*\}/g, (whole, name: string) => {
    const value = values.get(name)
    if (value) names.set(value, name)
    return value ?? whole
  })
  return sqlTables(plain, lineStarts(plain)).map((table) => {
    const also = names.get(table.name)
    return also ? { ...table, also } : table
  })
}

/** The tables a file describes. */
export function readTables(path: string, source: string): Table[] {
  const ending = endingOf(path)
  const starts = lineStarts(source)
  if (ending === "sql")
    return sqlTables(
      maskCode(source, { dash: true, slash: true, quotes: "'" }).code,
      starts
    )
  if (ending === "prisma")
    return prismaTables(
      maskCode(source, { slash: true, quotes: `"` }).code,
      source,
      starts
    )
  if (ending === "rb")
    return /create_table|add_foreign_key/.test(source)
      ? railsTables(source, starts)
      : []
  // Only files that can have some are looked through.
  const inText = tablesInText(source)
  if (/^[cm]?[jt]sx?$/.test(ending)) {
    if (!/Table\s*\(|\btable\s*\(|Schema\b|@Entity\b/.test(source))
      return inText
    const { code } = maskCode(source, {
      slash: true,
      quotes: `"'`,
      backtick: "code",
      regex: true,
    })
    const js = { code, source, starts }
    return [
      ...drizzleTables(js),
      ...mongooseTables(js),
      ...entityTables(js),
      ...inText,
    ]
  }
  if (ending === "py") {
    if (!/Model\b|User\b|__tablename__/.test(source)) return inText
    const { code } = maskCode(source, {
      hash: true,
      quotes: `"'`,
      triple: true,
    })
    return [...pythonTables({ code, source, starts }), ...inText]
  }
  if (/^(?:java|kt)$/.test(ending) && /@Entity\b/.test(source)) {
    const { code } = maskCode(source, { slash: true, quotes: `"'` })
    return [...javaTables({ code, source, starts }), ...inText]
  }
  return inText
}
