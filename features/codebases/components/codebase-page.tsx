"use client"

import type { ReactNode } from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { ArrowLeftIcon } from "lucide-react"
import { ErrorState } from "@/components/error/error-state"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { CODEBASES_PAGE } from "@/features/pika/lib/guides"
import { cn } from "@/lib/utils"
import { CodebasesProblem, isLost } from "../client/api"
import { codebaseOptions } from "../client/queries"
import { useUploads } from "../hooks/use-uploads"
import { CodebaseView } from "./codebase-view"
import { PICTURE, TALL } from "./diagram"
import { GoOn } from "./update-code"
import { UploadState } from "./upload-state"

/** The page of a codebase that can't be looked at, or not yet. */
function Shell({ name, children }: { name?: string; children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-5 px-4 pt-6 pb-24 sm:px-6">
      <Link
        href={CODEBASES_PAGE}
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeftIcon className="size-4" />
        Codebases
      </Link>
      {name && (
        <h1 className="text-xl font-semibold tracking-tight break-words">
          {name}
        </h1>
      )}
      {children}
    </div>
  )
}

function Opening() {
  return (
    <div
      role="status"
      className="mx-auto w-full max-w-[110rem] space-y-4 px-4 pt-5 pb-24 sm:px-6 lg:pb-5"
    >
      <span className="sr-only">Opening the codebase in your database</span>
      <div className="space-y-2">
        <Skeleton className="h-6 w-56" />
        <Skeleton className="h-4 w-40" />
      </div>
      <Skeleton className="h-8 w-64" />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_23rem] xl:grid-cols-[minmax(0,1fr)_27rem]">
        <Skeleton className={cn("rounded-xl", PICTURE)} />
        <Skeleton className={cn("h-64 rounded-xl", TALL)} />
      </div>
    </div>
  )
}

/** Opens a codebase from the person's own database. */
export function CodebasePage({ id }: { id: string }) {
  const { data, error, refetch } = useQuery(codebaseOptions(id))
  const { all } = useUploads()
  const upload = all.find((one) => one.id === id)

  if (data?.graph)
    return <CodebaseView codebase={data} graph={data.graph} upload={upload} />
  if (data)
    return (
      <Shell name={data.name}>
        {upload ? (
          <section className="space-y-3 rounded-xl border bg-card p-4 sm:p-5">
            <UploadState upload={upload} />
            {upload.phase !== "failed" && (
              <p className="text-sm text-muted-foreground">
                You can look around in the meantime. Only don&apos;t close this
                tab.
              </p>
            )}
          </section>
        ) : (
          <GoOn codebase={data} />
        )}
      </Shell>
    )
  if (!error) return <Opening />
  const isGone = error instanceof CodebasesProblem && error.status === 404
  return (
    <Shell>
      <ErrorState
        title={
          isLost(error)
            ? "Your database is not connected"
            : isGone
              ? "This codebase isn't there"
              : "This codebase could not be opened"
        }
        description={error.message}
        error={error}
        onRetry={() => void refetch()}
        retry={!isLost(error) && !isGone}
        report={!isLost(error) && !isGone}
        actions={
          (isLost(error) || isGone) && (
            <Button asChild variant="outline">
              <Link href={CODEBASES_PAGE}>
                {isLost(error) ? "Connect it" : "See your codebases"}
              </Link>
            </Button>
          )
        }
      />
    </Shell>
  )
}
