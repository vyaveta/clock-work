import z from "zod"
import { VIVA } from "../options"

/** What was said in a one-on-one so far, as every request about it takes it. */
export const saidShape = z
  .array(
    z.object({
      who: z.enum(["you", "pika"]),
      text: z.string().trim().min(1).max(VIVA.line),
    })
  )
  .max(VIVA.lines)
  .refine(
    (said) => said.reduce((sum, { text }) => sum + text.length, 0) <= 60_000,
    "That conversation is too long."
  )
