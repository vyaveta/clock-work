"use client"

import { useId, useMemo, useState, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import {
  FilePlusIcon,
  KeyRoundIcon,
  MessageCircleQuestionIcon,
  SquareCodeIcon,
  WorkflowIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { codeOptions } from "../client/queries"
import { useCodebase } from "../hooks/use-codebase"
import { relationsOf } from "../lib/digest"
import { START } from "../lib/facts"
import type { Outside } from "../lib/graph"
import { filesIn, labelOf, mainFiles, sizeOf } from "../lib/parts"
import type { RequestPath } from "../lib/requests"
import { counted } from "../lib/say"
import { requestName, type Picked } from "../lib/targets"
import type { Code } from "../types"
import { CodeText, RefChip } from "./code-text"
import { ExplainEach, Explanation } from "./explanation"
import { Method } from "./request-view"

/** What a box, a function, a request or a table is: in plain words, and with what it has to do with. */

function Head({ title, under }: { title: ReactNode; under?: ReactNode }) {
  return (
    <header className="min-w-0">
      <h2 className="leading-snug font-medium break-words">{title}</h2>
      {under && (
        <div className="mt-0.5 text-xs break-words text-muted-foreground">
          {under}
        </div>
      )}
    </header>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="space-y-1.5">
      <h3 id={id} className="text-xs font-medium text-muted-foreground">
        {title}
      </h3>
      {children}
    </section>
  )
}

/** The first few, and a button for the others. */
function Few({
  most,
  className,
  children,
}: {
  most: number
  className: string
  children: ReactNode[]
}) {
  const [all, setAll] = useState(false)
  // One alone behind a button may as well be shown.
  const shown =
    all || children.length <= most + 1 ? children : children.slice(0, most)
  return (
    <>
      <ul className={className}>{shown}</ul>
      {shown.length < children.length && (
        <button
          type="button"
          className="text-xs font-medium text-primary hover:underline"
          onClick={() => setAll(true)}
        >
          Show {children.length - shown.length} more
        </button>
      )}
    </>
  )
}

const CHIPS = "flex flex-wrap gap-1.5"

function Chip({
  onPress,
  isLoose,
  children,
}: {
  onPress: () => void
  isLoose?: boolean
  children: ReactNode
}) {
  return (
    <li className="max-w-full">
      <button
        type="button"
        onClick={onPress}
        className={cn(
          "flex max-w-full items-center gap-1.5 rounded-full border bg-background px-2.5 py-0.5 text-left text-xs transition-colors outline-none hover:border-primary focus-visible:ring-3 focus-visible:ring-ring/50",
          isLoose && "border-dashed text-muted-foreground"
        )}
      >
        {children}
      </button>
    </li>
  )
}

/** A file with what it says about itself. Pressing it opens its code. */
function FileLine({ file }: { file: number }) {
  const { graph, openCode } = useCodebase()
  const { path, about } = graph.files[file]
  return (
    <li>
      <button
        type="button"
        title={path}
        onClick={() => openCode({ path })}
        className="group/file block w-full rounded-md text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span className="font-mono text-xs break-all text-primary group-hover/file:underline">
          {labelOf(path)}
        </span>
        {about && (
          <span className="line-clamp-2 text-xs text-muted-foreground">
            {about}
          </span>
        )}
      </button>
    </li>
  )
}

const FILES = "space-y-1.5"

function Requests({
  title,
  requests,
}: {
  title: string
  requests: RequestPath[]
}) {
  const { showRequest } = useCodebase()
  if (!requests.length) return null
  return (
    <Section title={title}>
      <Few most={5} className={CHIPS}>
        {requests.map((request) => {
          const name = requestName(request)
          return (
            <Chip key={name} onPress={() => showRequest(name)}>
              <Method method={request.method} />
              <span className="truncate font-mono">{request.path}</span>
            </Chip>
          )
        })}
      </Few>
    </Section>
  )
}

/** Services, and what the code asks for but wasn't added. */
function Around({
  title,
  kind,
  list,
}: {
  title: string
  kind: "service" | "missing"
  list: Outside[]
}) {
  const { pick } = useCodebase()
  if (!list.length) return null
  return (
    <Section title={title}>
      <Few most={8} className={CHIPS}>
        {list.map(({ name }) => (
          <Chip
            key={name}
            isLoose={kind === "missing"}
            onPress={() => pick({ kind, name })}
          >
            <span className="truncate">{name}</span>
          </Chip>
        ))}
      </Few>
    </Section>
  )
}

function Tables({ title, tables }: { title: string; tables: number[] }) {
  const { graph, showTable } = useCodebase()
  if (!tables.length) return null
  return (
    <Section title={title}>
      <Few most={8} className={CHIPS}>
        {tables.map((table) => {
          const { name } = graph.tables[table]
          return (
            <Chip key={name} onPress={() => showTable(name)}>
              <span className="truncate">{name}</span>
            </Chip>
          )
        })}
      </Few>
    </Section>
  )
}

/** What some files have to do with everything else. `own`: their box, when it is drawn. */
function Relations({ files, own }: { files: number[]; own: string }) {
  const { graph, parts, pick, nameOf } = useCodebase()
  const relations = useMemo(() => relationsOf(graph, files), [graph, files])
  const partOf = useMemo(
    () =>
      new Map(
        parts.flatMap(({ id, files }) =>
          files.map((file) => [file, id] as const)
        )
      ),
    [parts]
  )
  /** Boxes that are drawn, and the files that are in none of them. */
  const grouped = (list: { file: number; weight: number }[]) => {
    const boxes = new Map<string, number>()
    const others: number[] = []
    for (const { file, weight } of list) {
      const part = partOf.get(file)
      if (part === undefined || part === own) others.push(file)
      else boxes.set(part, (boxes.get(part) ?? 0) + weight)
    }
    return {
      boxes: [...boxes].sort((a, b) => b[1] - a[1]).map(([id]) => id),
      others,
    }
  }
  const side = (title: string, list: { file: number; weight: number }[]) => {
    const { boxes, others } = grouped(list)
    if (!list.length) return null
    return (
      <Section title={title}>
        {boxes.length > 0 && (
          <Few most={8} className={CHIPS}>
            {boxes.map((id) => (
              <Chip key={id} onPress={() => pick({ kind: "part", id })}>
                <span className="truncate">{nameOf(id)}</span>
              </Chip>
            ))}
          </Few>
        )}
        {others.length > 0 && (
          <Few most={boxes.length ? 3 : 6} className={FILES}>
            {others.map((file) => (
              <FileLine key={file} file={file} />
            ))}
          </Few>
        )}
      </Section>
    )
  }
  return (
    <>
      {side("Uses", relations.uses)}
      {side("Used by", relations.usedBy)}
      <Around
        title="Services"
        kind="service"
        list={relations.services.map((index) => graph.services[index])}
      />
      <Tables title="Tables" tables={relations.tables} />
      <Requests
        title="Where it comes into play"
        requests={relations.requests.map((index) => graph.requests[index])}
      />
      <Around
        title="Not included"
        kind="missing"
        list={relations.missing.map((index) => graph.missing[index])}
      />
    </>
  )
}

/** The whole codebase, for when nothing is picked. */
function Whole() {
  const { graph, hasCode, parts, overview, pick, nameOf } = useCodebase()
  const lines = graph.files.reduce((sum, file) => sum + file.lines, 0)
  const about = new Map(
    overview?.parts.map(({ id, about }) => [id, about] as const)
  )
  return (
    <>
      <Head
        title={hasCode ? "The whole of it" : "What the text says"}
        under={
          graph.about ||
          `${counted(graph.files.length, "file")}, ${counted(lines, "line")}`
        }
      />
      <Explanation
        target={{ kind: "overview" }}
        ask={hasCode ? "Explain the whole of it" : "Draw and explain it"}
        show={({ body }) =>
          body.kind === "overview" && (
            <div className="space-y-4">
              <CodeText source={body.overview.summary} />
              {body.overview.start.length > 0 && (
                <Section title="Where to start reading">
                  <ol className="space-y-1.5 text-sm">
                    {body.overview.start.map(({ path, why }) => (
                      <li key={path}>
                        <RefChip place={{ path }} className="ml-0" /> {why}
                      </li>
                    ))}
                  </ol>
                </Section>
              )}
            </div>
          )
        }
      />
      {hasCode && overview && (
        <ExplainEach targets={parts.map(({ id }) => ({ kind: "part", id }))} />
      )}
      {hasCode && (
        <Section title="What is in it">
          <ul className="space-y-1">
            {parts.map((part) => (
              <li key={part.id}>
                <button
                  type="button"
                  onClick={() => pick({ kind: "part", id: part.id })}
                  className="-mx-2 block w-[calc(100%+1rem)] rounded-md px-2 py-1 text-left outline-none hover:bg-accent/60 focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <span className="text-sm font-medium break-words">
                    {nameOf(part.id)}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {about.get(part.id) || sizeOf(graph, part)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  )
}

/** A folder or a file. */
function PartPanel({ id }: { id: string }) {
  const { graph, within, overview, nameOf, lookInside, openCode } =
    useCodebase()
  const files = useMemo(() => filesIn(graph, id), [graph, id])
  const only = files.length === 1 ? graph.files[files[0]] : null
  const inside = only ? (only.kind === "code" ? only.path : null) : id
  const name = nameOf(id)
  const place = only?.path ?? (id.includes("*") ? "" : id)
  const about = overview?.parts.find((part) => part.id === id)?.about
  return (
    <>
      <Head
        title={name}
        under={
          <>
            {place && place !== name && (
              <span className="font-mono break-all">{place} · </span>
            )}
            {sizeOf(graph, { id, name, files })}
          </>
        }
      />
      {(about || only?.about) && (
        <p className="text-sm">{about || only?.about}</p>
      )}
      <div className="flex flex-wrap gap-2 empty:hidden">
        {inside && inside !== within && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => lookInside(inside)}
          >
            <WorkflowIcon />
            Look inside
          </Button>
        )}
        {only && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => openCode({ path: only.path })}
          >
            <SquareCodeIcon />
            Open the code
          </Button>
        )}
      </div>
      <Explanation target={{ kind: "part", id }} />
      {!only && (
        <Section title="Its main files">
          <Few most={5} className={FILES}>
            {mainFiles(graph, { files }, 24).map((file) => (
              <FileLine key={file} file={file} />
            ))}
          </Few>
        </Section>
      )}
      <Relations files={files} own={id} />
    </>
  )
}

const SHORT = 40

/** The first lines of a function, right where it is explained. */
function Snippet({
  code: { text, from },
  line,
  end,
  onOpen,
}: {
  code: Code
  line: number
  end: number
  onOpen: () => void
}) {
  const lines = text
    .split("\n")
    .slice(line - from, Math.min(end, line + SHORT - 1) - from + 1)
  if (line < from || !lines.length) return null
  return (
    <Section title="Its code">
      <div className="overflow-hidden rounded-lg border bg-muted/30">
        <pre
          // The keys that scroll need something to scroll.
          tabIndex={0}
          className="max-h-64 overflow-auto p-3 font-mono text-[11px] leading-4.5 outline-none"
        >
          <code>{lines.join("\n")}</code>
        </pre>
      </div>
      <button
        type="button"
        className="text-xs font-medium text-primary hover:underline"
        onClick={onOpen}
      >
        {end - line + 1 > SHORT
          ? `Open all ${end - line + 1} lines`
          : "Open it in its file"}
      </button>
    </Section>
  )
}

/** One function, or whatever else a file is made of. */
function ItemPanel({ path, name }: { path: string; name: string }) {
  const { id, graph, openCode } = useCodebase()
  const at = graph.files.findIndex((file) => file.path === path)
  const { data } = useQuery(codeOptions(id, graph.files[at]))
  const item = data?.facts.items.find((one) => one.name === name)
  const place = {
    path,
    ...(item ? { line: item.line, end: item.end } : {}),
  }
  const requests = graph.requests.filter(({ steps }) =>
    steps.some(
      (step) => step.kind === "item" && step.file === at && step.name === name
    )
  )
  return (
    <>
      <Head
        title={name === START ? "What runs first" : name}
        under={<RefChip place={place} className="ml-0" />}
      />
      {item?.about && <p className="text-sm">{item.about}</p>}
      <Explanation
        target={{ kind: "item", path, name }}
        lines={item && item.end - item.line + 1}
      />
      {data && item && (
        <Snippet
          code={data}
          line={item.line}
          end={item.end}
          onOpen={() => openCode(place)}
        />
      )}
      <Requests title="Where it comes into play" requests={requests} />
    </>
  )
}

/** What happens when someone opens a page, or sends something. */
function RequestPanel({ name }: { name: string }) {
  const { graph } = useCodebase()
  const request = graph.requests.find((one) => requestName(one) === name)!
  const { steps } = request
  const named = (kind: "table" | "service" | "missing") =>
    new Set(steps.flatMap((step) => (step.kind === kind ? [step.name] : [])))
  const [tables, services, missing] = [
    named("table"),
    named("service"),
    named("missing"),
  ]
  return (
    <>
      <Head
        title={
          <span className="flex items-start gap-2">
            <Method method={request.method} />
            <span className="min-w-0 font-mono text-sm break-all">
              {request.path}
            </span>
          </span>
        }
        under={
          <>
            {counted(steps.length, "step")}, starting in{" "}
            <RefChip
              place={{
                path: graph.files[request.file].path,
                line: request.line,
              }}
            />
          </>
        }
      />
      <Explanation target={{ kind: "request", name }} />
      <Tables
        title="Tables it gets to"
        tables={graph.tables.flatMap(({ name }, index) =>
          tables.has(name) ? [index] : []
        )}
      />
      <Around
        title="Services it uses"
        kind="service"
        list={graph.services.filter(({ name }) => services.has(name))}
      />
      <Around
        title="Not included"
        kind="missing"
        list={graph.missing.filter(({ name }) => missing.has(name))}
      />
    </>
  )
}

function TablePanel({ name }: { name: string }) {
  const { graph, showTable } = useCodebase()
  const at = graph.tables.findIndex((table) => table.name === name)
  const { file, line, fields, also } = graph.tables[at]
  const links = graph.tableLinks.filter(
    ({ from, to }) => from === at || to === at
  )
  const users = graph.tableUses.flatMap(([user, table]) =>
    table === at ? [user] : []
  )
  return (
    <>
      <Head
        title={name}
        under={
          <>
            Table{also && also !== name ? `, also called ${also}` : ""}, from{" "}
            <RefChip place={{ path: graph.files[file].path, line }} />
          </>
        }
      />
      <Explanation target={{ kind: "table", name }} />
      {links.length > 0 && (
        <Section title="Linked with">
          <Few most={8} className={CHIPS}>
            {links.map(({ from, to, field }, index) => {
              const other = graph.tables[from === at ? to : from].name
              return (
                <Chip key={index} onPress={() => showTable(other)}>
                  <span className="truncate">{other}</span>
                  <span className="truncate text-muted-foreground">
                    {from === at ? `by ${field}` : `by its ${field}`}
                  </span>
                </Chip>
              )
            })}
          </Few>
        </Section>
      )}
      {fields.length > 0 && (
        <Section title={counted(fields.length, "field")}>
          <Few most={12} className="divide-y rounded-lg border text-xs">
            {fields.map(({ name, type, key }) => (
              <li
                key={name}
                className="flex items-center justify-between gap-3 px-2.5 py-1"
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate">{name}</span>
                  {key && (
                    <KeyRoundIcon
                      aria-label="its key"
                      className="size-3 shrink-0 text-muted-foreground"
                    />
                  )}
                </span>
                <span className="truncate font-mono text-[11px] text-muted-foreground">
                  {type}
                </span>
              </li>
            ))}
          </Few>
        </Section>
      )}
      {users.length > 0 && (
        <Section title="Files that use it">
          <Few most={6} className={FILES}>
            {users.map((user) => (
              <FileLine key={user} file={user} />
            ))}
          </Few>
        </Section>
      )}
    </>
  )
}

/** All tables, for when none is picked. In a big diagram, this is the way to find one. */
export function TablesPanel() {
  const { graph, showTable } = useCodebase()
  return (
    <>
      <Head
        title={counted(graph.tables.length, "table")}
        under="A line leads from the field that points somewhere to the table it points to."
      />
      <ul>
        {graph.tables.map(({ name, fields }) => (
          <li key={name}>
            <button
              type="button"
              onClick={() => showTable(name)}
              className="-mx-2 flex w-[calc(100%+1rem)] items-baseline justify-between gap-3 rounded-md px-2 py-1 text-left text-sm outline-none hover:bg-accent/60 focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <span className="min-w-0 truncate">{name}</span>
              {fields.length > 0 && (
                <span className="shrink-0 text-xs text-muted-foreground">
                  {counted(fields.length, "field")}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

/** Something that isn't in the code: a service, or a file that wasn't added. There is nothing to explain there. */
function OutsidePanel({
  kind,
  name,
  onAsk,
}: {
  kind: "service" | "missing"
  name: string
  onAsk: (question: string) => void
}) {
  const { graph, update } = useCodebase()
  const { about, by } = graph[kind === "service" ? "services" : "missing"].find(
    (one) => one.name === name
  )!
  const isService = kind === "service"
  return (
    <>
      <Head
        title={name}
        under={isService ? about || "A service" : "Not included"}
      />
      {!isService && (
        <p className="text-sm text-muted-foreground">
          The code asks for this, but it isn&apos;t in what you added. Add it,
          and it gets a box of its own.
        </p>
      )}
      {isService ? (
        <Button
          size="sm"
          variant="outline"
          onClick={() => onAsk(`What is ${name} used for here?`)}
        >
          <MessageCircleQuestionIcon />
          Ask what it is used for
        </Button>
      ) : (
        <Button size="sm" variant="outline" onClick={update}>
          <FilePlusIcon />
          Add files
        </Button>
      )}
      <Section
        title={isService ? "Files that use it" : "Files that ask for it"}
      >
        <Few most={8} className={FILES}>
          {by.map((file) => (
            <FileLine key={file} file={file} />
          ))}
        </Few>
      </Section>
    </>
  )
}

/** A box that was drawn from a readme. */
function BoxPanel({ name }: { name: string }) {
  const { drawn, pick } = useCodebase()
  const box = drawn?.boxes.find((one) => one.name === name)
  if (!box || !drawn) return <Whole />
  const nameFor = (id: string) => drawn.boxes.find((one) => one.id === id)?.name
  const links = drawn.links.filter(
    ({ from, to }) => from === box.id || to === box.id
  )
  return (
    <>
      <Head title={name} under="As the text describes it" />
      <p className="text-sm">{box.about}</p>
      <Explanation target={{ kind: "box", name }} />
      {links.length > 0 && (
        <Section title="Linked with">
          <ul className={CHIPS}>
            {links.map(({ from, to, label }, index) => {
              const other = nameFor(from === box.id ? to : from)
              return (
                other && (
                  <Chip
                    key={index}
                    onPress={() => pick({ kind: "box", name: other })}
                  >
                    <span className="truncate">{other}</span>
                    {label && (
                      <span className="truncate text-muted-foreground">
                        {label}
                      </span>
                    )}
                  </Chip>
                )
              )
            })}
          </ul>
        </Section>
      )}
    </>
  )
}

/** Null: there is only a list to show, that of the tables. */
export function Panel({
  subject,
  onAsk,
}: {
  subject: Picked | null
  onAsk: (question: string) => void
}) {
  if (!subject) return <TablesPanel />
  switch (subject.kind) {
    case "overview":
      return <Whole />
    case "part":
      return <PartPanel id={subject.id} />
    case "item":
      return <ItemPanel path={subject.path} name={subject.name} />
    case "request":
      return <RequestPanel name={subject.name} />
    case "table":
      return <TablePanel name={subject.name} />
    case "box":
      return <BoxPanel name={subject.name} />
    default:
      return (
        <OutsidePanel kind={subject.kind} name={subject.name} onAsk={onAsk} />
      )
  }
}

/** What a subject is called, in one line. */
export function titleOf(
  subject: Picked,
  nameOf: (id: string) => string
): string {
  switch (subject.kind) {
    case "overview":
      return "the whole of it"
    case "part":
      return nameOf(subject.id)
    default:
      return subject.name === START ? "what runs first" : subject.name
  }
}
