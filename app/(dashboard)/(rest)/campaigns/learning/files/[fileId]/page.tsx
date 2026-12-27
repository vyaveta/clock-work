import type { Metadata } from "next"
import { notFound, redirect } from "next/navigation"
import { FileTalk, OneFile } from "@/features/documents/components/file-talk"
import { openFile } from "@/features/documents/server/service"
import { listFiles } from "@/features/documents/server/store"
import { ALL_FILES } from "@/features/documents/types"
import { FILES_PAGE } from "@/features/pika/lib/guides"
import { requirePage } from "@/lib/page-access"

export const metadata: Metadata = { title: "Talk about a file" }

export default async function FileTalkPage({
  params,
}: {
  params: Promise<{ fileId: string }>
}) {
  const session = await requirePage("/campaigns/learning/files")
  const { fileId } = await params
  if (fileId === ALL_FILES) {
    const files = (await listFiles(session.user.id))
      .filter(({ status }) => status === "ready")
      .map(({ id, name, pages }) => ({ id, name, pages }))
    if (!files.length) redirect(FILES_PAGE)
    return <FileTalk key={ALL_FILES} subject={{ kind: "all", files }} />
  }
  const file = await openFile(session.user.id, fileId)
  if (!file) notFound()
  // Not all of it is there. The list says what to do about it.
  if (file.status !== "ready") redirect(FILES_PAGE)
  return <OneFile key={file.id} file={file} />
}
