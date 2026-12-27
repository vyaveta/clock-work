"use client"

import { useEffect, useRef } from "react"
import { WhenOpen } from "@/features/sidebar/components/sidebar-context"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { SparklesIcon } from "lucide-react"
import { toast } from "sonner"
import { formatCount } from "@/features/executions/limits"
import { Meter } from "@/features/learning/components/figures"
import { LearningNav } from "@/features/learning/components/learning-nav"
import { openPanel } from "@/features/pika/client/panel"
import { useNewKey } from "@/features/pika/hooks/use-new-key"
import { usePikaSetup } from "@/features/pika/hooks/use-pika-setup"
import { FILES_PAGE } from "@/features/pika/lib/guides"
import { addFiles } from "../client/adding"
import * as api from "../client/api"
import { keepEmbedding, useEmbeddings } from "../client/embedding"
import { readFile } from "../client/read"
import { useFiles } from "../hooks/use-files"
import type { FilesOverview } from "../server/service"
import { AddFiles } from "./add-files"
import { FileList } from "./file-list"
import { aiStateOf, ConnectAi, GetReady, NEW_AI } from "./get-ready"

/** The page with someone's files: getting ready, adding them, and opening one to talk about it. */
export function FilesHome({ initial }: { initial: FilesOverview }) {
  const router = useRouter()
  const { files, databases, limits, used, refresh } = useFiles(initial)
  const setup = usePikaSetup()
  useNewKey(setup, FILES_PAGE)
  const ai = aiStateOf(setup)
  const byWordsOnly = [...useEmbeddings().values()].some(
    ({ needsKey }) => needsKey
  )

  // Whoever has gone on to something else isn't taken away from it.
  const here = useRef(false)
  useEffect(() => {
    here.current = true
    return () => {
      here.current = false
    }
  }, [])

  const add = (picked: File[], credentialId: string | null) => {
    void addFiles(picked, {
      limits,
      used,
      credentialId,
      read: readFile,
      start: api.startFile,
      send: api.sendPassages,
      remove: (id) => api.removeFile(id, true),
      onAdded: (file, alone) => {
        void refresh()
        void keepEmbedding(file, api.embedMore)
        const open = () => router.push(`${FILES_PAGE}/${file.id}?start=explain`)
        if (alone && here.current) open()
        else
          toast.success(`${file.name} is ready.`, {
            action: { label: "Talk about it", onClick: open },
          })
      },
    })
  }

  const isReady = databases.length > 0
  return (
    // The music button floats over the end of the page.
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 pt-6 pb-24 sm:px-6 lg:pt-8">
      <LearningNav current="files" />
      <header>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          Files
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Add a PDF or a Word file. Pika explains it, answers your questions
          about it, and shows you the page each answer comes from.{" "}
          <WhenOpen page="/pika">
            <button
              type="button"
              className="font-medium text-primary hover:underline"
              onClick={() => openPanel("How do I talk to you about a file?")}
            >
              Ask Pika how it works
            </button>
          </WhenOpen>
        </p>
      </header>

      {!isReady && <GetReady hasDatabase={false} ai={ai} />}
      {isReady && (ai.kind === "none" || ai.kind === "unused") && (
        <section className="flex flex-wrap items-center gap-3 rounded-xl border bg-card px-4 py-3 text-sm">
          <SparklesIcon aria-hidden className="size-4 shrink-0 text-primary" />
          <p className="min-w-0 flex-1 basis-64">
            {ai.kind === "unused"
              ? `You have a ${ai.name} key. Pika can explain your files with it.`
              : "Connect an AI, so Pika can explain your files. Until then it only finds the parts that fit your question. Gemini has a free tier."}
          </p>
          <ConnectAi ai={ai} />
        </section>
      )}

      {isReady && (
        <AddFiles
          limits={limits}
          used={used}
          databases={databases}
          onPick={add}
        />
      )}

      {files.length > 0 && (
        <section className="space-y-3" aria-label="Your files">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
            <h2 className="font-medium">Your files</h2>
            {!!limits.files && (
              <div className="flex items-center gap-3 text-xs text-muted-foreground">
                <Meter
                  value={used}
                  max={limits.files}
                  label="Files you have"
                  className="h-1.5 w-24"
                />
                {used > limits.files
                  ? `${formatCount(used)} files, ${formatCount(limits.files)} allowed`
                  : `${formatCount(used)} of ${formatCount(limits.files)} files`}
              </div>
            )}
          </div>
          <FileList files={files} onRemoved={() => void refresh()} />
          {byWordsOnly && (
            <p className="text-xs text-muted-foreground">
              Pika finds things in these files by their words. With a free
              Gemini key it also finds what is said in other words.{" "}
              <Link
                href={NEW_AI}
                className="font-medium text-primary hover:underline"
              >
                Connect Gemini
              </Link>
            </p>
          )}
        </section>
      )}
    </div>
  )
}
