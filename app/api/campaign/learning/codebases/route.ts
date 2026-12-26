import z from "zod"
import { explainAll } from "@/features/codebases/server/explain"
import * as codebases from "@/features/codebases/server/service"
import { squeezed } from "@/features/codebases/server/squeezed"
import { LEVELS } from "@/features/codebases/types"
import { learningRoute } from "@/features/learning/server/route"

// A database on a free plan can take a few seconds to wake up, and an AI takes its time too.
export const maxDuration = 60

const id = z.string().min(1).max(60)
const path = z.string().min(1).max(800)
const name = z
  .string()
  .trim()
  .min(1, "Give it a name.")
  .max(120, "That name is too long.")

const request = z.discriminatedUnion("action", [
  z.object({ action: z.literal("list") }),
  z.object({ action: z.literal("create"), name }),
  // Files come in batches: a codebase can be larger than what fits into one request.
  z.object({
    action: z.literal("add"),
    id,
    files: z
      .array(
        z.object({
          path,
          text: z.string().max(4_000_000),
          piece: z
            .object({ at: z.int().min(0).max(100_000), last: z.boolean() })
            .optional(),
        })
      )
      .min(1)
      .max(2000),
  }),
  z.object({ action: z.literal("hashes"), id }),
  z.object({
    action: z.literal("finish"),
    id,
    gone: z.array(path).max(50_000),
  }),
  z.object({ action: z.literal("open"), id }),
  z.object({ action: z.literal("rename"), id, name }),
  z.object({ action: z.literal("remove"), id }),
  z.object({
    action: z.literal("code"),
    id,
    path,
    line: z.int().positive().max(10_000_000).optional(),
  }),
  z.object({
    action: z.literal("overview"),
    id,
    level: z.enum(LEVELS),
  }),
  z.object({ action: z.literal("clear-talk"), id }),
  z.object({
    action: z.literal("database"),
    to: z.string().min(1).max(100),
  }),
])

/** Everything about someone's codebases, which are in their own database. */
export const POST = learningRoute(request, async (userId, input) => {
  switch (input.action) {
    case "list":
      return codebases.listCodebases(userId)
    case "create":
      return codebases.createCodebase(userId, input.name)
    case "add":
      return codebases.addFiles(userId, input)
    case "hashes":
      return squeezed(await codebases.listHashes(userId, input.id))
    case "finish":
      return squeezed(await codebases.finishCodebase(userId, input))
    case "open":
      return squeezed(await codebases.openCodebase(userId, input.id))
    case "rename":
      return codebases.renameCodebase(userId, input)
    case "remove":
      return codebases.removeCodebase(userId, input.id)
    case "code":
      return codebases.readCode(userId, input)
    case "overview":
      return explainAll(userId, input)
    case "clear-talk":
      return codebases.clearTalk(userId, input.id)
    case "database":
      return codebases.changeDatabase(userId, input.to)
  }
})
