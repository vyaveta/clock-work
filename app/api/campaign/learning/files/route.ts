import z from "zod"
import { lookUp } from "@/features/documents/server/ask"
import {
  addPassages,
  clearConversation,
  embedMore,
  readConversation,
  removeFile,
  startFile,
} from "@/features/documents/server/service"
import { BATCH, FILE_NAME, PASSAGE, QUESTION } from "@/features/documents/types"
import { learningRoute } from "@/features/learning/server/route"

// A database on a free plan can take a while to wake up.
export const maxDuration = 60

const id = z.string().min(1).max(64)
const count = z.int().min(0).max(100_000_000)

const request = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("start"),
    name: z.string().trim().min(1, "The file has no name.").max(FILE_NAME),
    kind: z.enum(["pdf", "docx"]),
    pages: count.min(1),
    guessed: z.boolean(),
    empty: count,
    size: count,
    characters: count.min(1, "There is no text in this file."),
    passages: count.min(1, "There is no text in this file."),
    sections: z
      .array(
        z.object({
          title: z.string().max(200),
          page: count.min(1),
          level: z.int().min(1).max(9),
        })
      )
      .max(300),
    credentialId: z.string().max(100).nullable(),
  }),
  z.object({
    action: z.literal("passages"),
    id,
    passages: z
      .array(
        z.object({
          position: count,
          page: count.min(1),
          heading: z.string().max(200),
          content: z.string().min(1).max(PASSAGE),
        })
      )
      .min(1)
      .max(BATCH.passages),
  }),
  z.object({ action: z.literal("embed"), id }),
  z.object({ action: z.literal("open"), id }),
  z.object({ action: z.literal("clear"), id }),
  z.object({
    action: z.literal("find"),
    id,
    question: z.string().trim().min(1).max(QUESTION),
  }),
  z.object({
    action: z.literal("remove"),
    id,
    anyway: z.boolean().default(false),
  }),
])

/** Everything about files that goes to the person's own database. Quick reads are in features/documents/server/routers.ts. */
export const POST = learningRoute(request, async (userId, input) => {
  switch (input.action) {
    case "start":
      return { file: await startFile(userId, input) }
    case "passages":
      return { file: await addPassages(userId, input.id, input.passages) }
    case "embed":
      return embedMore(userId, input.id)
    case "open":
      return { messages: await readConversation(userId, input.id) }
    case "find":
      return { text: await lookUp(userId, { ...input, file: input.id }) }
    case "clear":
      await clearConversation(userId, input.id)
      return { cleared: true }
    case "remove":
      await removeFile(userId, input.id, input.anyway)
      return { removed: true }
  }
})
