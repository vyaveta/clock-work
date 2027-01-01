"use client"

import { Fragment, useSyncExternalStore, type ReactNode } from "react"
import Link from "next/link"
import {
  ArrowLeftRightIcon,
  BookOpenIcon,
  ChevronDownIcon,
  DatabaseIcon,
  FileJsonIcon,
  FileTextIcon,
  ServerIcon,
  TriangleAlertIcon,
  WalletIcon,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { API_PATH, ENDPOINTS, ERRORS, type Endpoint } from "../api/endpoints"
import {
  curlOf,
  fieldsOf,
  markdownGuide,
  openApi,
  RULES,
  startCode,
  type Field,
} from "../api/guide"
import { saveFile } from "../client/save"
import { MONEY_PAGE } from "../options"
import { ApiKeys } from "./api-keys"
import { CopyButton } from "./copy-button"

const KNOWN = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "")
/** The address other apps reach Clock Work at. */
const useBase = () =>
  useSyncExternalStore(
    () => () => undefined,
    () => KNOWN || window.location.origin,
    () => KNOWN || ""
  )

/** Words with `code` in them. */
function Words({ children }: { children: string }) {
  return children.split("`").map((part, at) =>
    at % 2 ? (
      <code key={at} className="rounded bg-muted px-1 py-0.5 text-[0.9em]">
        {part}
      </code>
    ) : (
      <Fragment key={at}>{part}</Fragment>
    )
  )
}

function Code({ text, label }: { text: string; label: string }) {
  return (
    <div className="relative min-w-0">
      <pre
        // Long lines scroll, and a keyboard has to reach them.
        tabIndex={0}
        aria-label={label}
        className="max-h-96 overflow-auto rounded-lg border bg-muted/50 p-3 pr-10 text-xs leading-relaxed outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <code>{text}</code>
      </pre>
      <CopyButton
        text={text}
        label={label}
        className="absolute top-1.5 right-1.5 bg-background/80"
      />
    </div>
  )
}

function Fields({ title, fields }: { title: string; fields: Field[] }) {
  if (!fields.length) return null
  return (
    <div>
      <h4 className="mb-1.5 text-sm font-medium">{title}</h4>
      <dl className="divide-y rounded-lg border">
        {fields.map(({ name, type, isNeeded, about }) => (
          <div
            key={name}
            className="grid gap-x-4 gap-y-0.5 px-3 py-2 text-sm sm:grid-cols-[13rem_minmax(0,1fr)]"
          >
            <dt className="min-w-0">
              <code className="text-xs font-medium break-words">{name}</code>
              {isNeeded && (
                <span className="ml-1.5 text-xs text-primary">needed</span>
              )}
              <span className="block text-xs break-words text-muted-foreground">
                {type}
              </span>
            </dt>
            <dd className="text-muted-foreground">{about}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function Method({ children }: { children: Endpoint["method"] }) {
  return (
    <span
      className={cn(
        "w-16 shrink-0 rounded-md border px-1.5 py-0.5 text-center font-mono text-xs font-medium",
        children === "GET" && "text-muted-foreground",
        (children === "POST" || children === "PATCH") &&
          "border-primary/40 bg-primary/10 text-primary",
        children === "DELETE" &&
          "border-destructive/40 bg-destructive/10 text-destructive"
      )}
    >
      {children}
    </span>
  )
}

function OneEndpoint({ endpoint, base }: { endpoint: Endpoint; base: string }) {
  const { id, method, path, title, about, writes, status, query, body } =
    endpoint
  return (
    <details id={id} className="group">
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 outline-none hover:bg-muted/50 focus-visible:bg-muted/50 [&::-webkit-details-marker]:hidden">
        <Method>{method}</Method>
        <span className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-3">
          <code className="block text-sm break-all">{path}</code>
          <span className="block text-sm text-muted-foreground">{title}</span>
        </span>
        {writes && (
          <Badge variant="secondary" className="hidden sm:inline-flex">
            needs a key that can write
          </Badge>
        )}
        <ChevronDownIcon
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="grid gap-4 border-t bg-background/50 p-4 xl:grid-cols-2">
        <div className="min-w-0 space-y-4">
          <p className="text-sm">
            <Words>{about}</Words>
          </p>
          <Fields title="In the address" fields={fieldsOf(query)} />
          <Fields title="In the body, as JSON" fields={fieldsOf(body)} />
        </div>
        <div className="min-w-0 space-y-4">
          <div>
            <h4 className="mb-1.5 text-sm font-medium">Ask</h4>
            <Code text={curlOf(endpoint, base)} label="the request" />
          </div>
          <div>
            <h4 className="mb-1.5 text-sm font-medium">Answer, {status}</h4>
            <Code
              text={JSON.stringify(endpoint.example.answer, null, 2)}
              label="the answer"
            />
          </div>
        </div>
      </div>
    </details>
  )
}

function Stop({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof ServerIcon
  title: string
  children: ReactNode
}) {
  return (
    <div className="flex min-w-0 flex-1 items-start gap-3 rounded-xl border bg-card p-4">
      <span className="rounded-lg bg-primary/10 p-2 text-primary">
        <Icon aria-hidden className="size-5" />
      </span>
      <div className="min-w-0">
        <p className="font-medium">{title}</p>
        <p className="text-sm text-muted-foreground">{children}</p>
      </div>
    </div>
  )
}

/** For admins: the API that other money apps can use, its keys, and its documentation to hand on. */
export function ApiView({ isConnected }: { isConnected: boolean }) {
  const base = useBase()
  const isHere = /^https?:\/\/(localhost|127\.|\[::1\])/.test(base)
  return (
    <div className="space-y-10">
      <section aria-labelledby="what" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <h2 id="what" className="text-lg font-semibold">
              Connect another money app
            </h2>
            <p className="text-sm text-muted-foreground">
              What is paid in the other app shows up in your Money page, and
              what you tell Pika shows up over there. Give the developer a key
              and the guide.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <CopyButton
              text={markdownGuide(base)}
              label="the whole guide"
              size="sm"
              variant="outline"
            >
              Copy the guide
            </CopyButton>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                saveFile(
                  markdownGuide(base),
                  "clock-work-money-api.md",
                  "text/markdown"
                )
              }
            >
              <FileTextIcon />
              Guide (.md)
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                saveFile(
                  JSON.stringify(openApi(base), null, 2),
                  "clock-work-money-api.json",
                  "application/json"
                )
              }
            >
              <FileJsonIcon />
              OpenAPI (.json)
            </Button>
          </div>
        </div>
        <div className="flex flex-col items-stretch gap-2 lg:flex-row lg:items-center">
          <Stop icon={WalletIcon} title="The other app">
            Its server sends payments with the key
          </Stop>
          <ArrowLeftRightIcon
            aria-hidden
            className="size-5 shrink-0 rotate-90 self-center text-muted-foreground lg:rotate-0"
          />
          <Stop icon={ServerIcon} title="Clock Work's API">
            Checks the key, and never saves the same payment twice
          </Stop>
          <ArrowLeftRightIcon
            aria-hidden
            className="size-5 shrink-0 rotate-90 self-center text-muted-foreground lg:rotate-0"
          />
          <Stop icon={DatabaseIcon} title="Your own database">
            The same payments that Money and Pika use
          </Stop>
        </div>
        {!isConnected && (
          <p className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
            <TriangleAlertIcon aria-hidden className="size-4 shrink-0" />
            <span className="min-w-0 flex-1 basis-60">
              You have no database for your payments yet, so the API has nothing
              to open. Set up Money first.
            </span>
            <Button asChild size="sm" variant="outline">
              <Link href={MONEY_PAGE}>Open Money</Link>
            </Button>
          </p>
        )}
        {isHere && (
          <p className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
            <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span>
              {base} is only this computer. Another app can reach it once Clock
              Work runs at a public address, and NEXT_PUBLIC_APP_URL says which.
            </span>
          </p>
        )}
      </section>

      <ApiKeys />

      <section aria-labelledby="start" className="space-y-4">
        <div>
          <h2 id="start" className="text-lg font-semibold">
            How to call it
          </h2>
          <p className="text-sm text-muted-foreground">
            Every address starts with this, and every request carries the key.
          </p>
        </div>
        <div className="grid gap-3 lg:grid-cols-2">
          <Code text={`${base}${API_PATH}`} label="the address" />
          <Code text="Authorization: Bearer cwk_…" label="the header" />
        </div>
        <ul className="grid gap-x-8 gap-y-2 text-sm lg:grid-cols-2">
          {RULES.map((rule) => (
            <li key={rule} className="flex gap-2.5">
              <span
                aria-hidden
                className="mt-2 size-1.5 shrink-0 rounded-full bg-primary"
              />
              <span className="min-w-0">
                <Words>{rule}</Words>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="endpoints" className="space-y-4">
        <div>
          <h2 id="endpoints" className="text-lg font-semibold">
            Everything it can do
          </h2>
          <p className="text-sm text-muted-foreground">
            The server checks requests with this same list, so what is written
            here is what runs.
          </p>
        </div>
        <div className="divide-y overflow-hidden rounded-xl border bg-card">
          {ENDPOINTS.map((endpoint) => (
            <OneEndpoint key={endpoint.id} endpoint={endpoint} base={base} />
          ))}
        </div>
      </section>

      <section aria-labelledby="code" className="space-y-4">
        <div>
          <h2 id="code" className="text-lg font-semibold">
            A sync to start from
          </h2>
          <p className="text-sm text-muted-foreground">
            JavaScript for the other app&apos;s server. It is in the guide too.
          </p>
        </div>
        <Code text={startCode(base)} label="the code" />
      </section>

      <section aria-labelledby="errors" className="space-y-4">
        <h2 id="errors" className="text-lg font-semibold">
          When something goes wrong
        </h2>
        <dl className="divide-y rounded-xl border bg-card text-sm">
          {ERRORS.map(({ status, code, about }) => (
            <div
              key={code}
              className="grid gap-x-4 gap-y-0.5 px-4 py-2.5 sm:grid-cols-[14rem_minmax(0,1fr)]"
            >
              <dt className="font-mono text-xs leading-5">
                {status} {code}
              </dt>
              <dd className="text-muted-foreground">{about}</dd>
            </div>
          ))}
        </dl>
      </section>

      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <BookOpenIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
        <span>
          How it is built, with diagrams, is in{" "}
          <Link
            href="/admin/documentation/money"
            className="underline underline-offset-4 hover:text-foreground"
          >
            Documentation
          </Link>
          .
        </span>
      </p>
    </div>
  )
}
