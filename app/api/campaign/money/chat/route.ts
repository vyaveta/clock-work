import z from "zod"
import { isPlausibleToday } from "@/features/learning/lib/dates"
import { PROVIDER_IDS } from "@/features/learning/ai-providers"
import { learningRoute } from "@/features/learning/server/route"
import { changeShape, idShape, timeShape } from "@/features/money/lib/shapes"
import { LIMITS } from "@/features/money/options"
import { readScreenshot, send } from "@/features/money/server/chat"
import * as money from "@/features/money/server/service"

// A picture is read first, and then an AI answers.
export const maxDuration = 60

const today = z
  .string()
  .refine(isPlausibleToday, "Check the date and time of your device.")
const message = z.int().positive()
const card = z.int().min(0).max(20)
const file = (most: number, problem: string) =>
  z.object({
    type: z.string().max(60),
    data: z.base64().max(Math.ceil(most * 1.4), problem),
  })
const image = file(LIMITS.image, "That picture is too large.")
const choice = z
  .object({
    provider: z.enum(PROVIDER_IDS),
    credentialId: z.string().min(1).max(100),
    model: z.string().min(1).max(200),
  })
  .nullable()

const request = z.union([
  z
    .object({
      action: z.literal("send"),
      // Made by the page, so that a first message that is sent again doesn't make two chats.
      chat: z.uuid(),
      today,
      time: timeShape,
      text: z
        .string()
        .trim()
        .max(LIMITS.message, "That is too long for one message."),
      image: image.nullable(),
      voice: file(LIMITS.voice, "That voice message is too long.")
        .extend({
          seconds: z
            .number()
            .min(0)
            .max(LIMITS.seconds + 10),
          wave: z.array(z.number().min(0).max(100)).max(100),
        })
        .nullable(),
      choice,
    })
    .refine(({ text, image }) => text !== "" || image !== null, {
      message: "Say or send something first.",
    }),
  z.object({ action: z.literal("read"), today, image, choice }),
  z.object({ action: z.literal("chats") }),
  z.object({ action: z.literal("messages"), chat: idShape }),
  z.object({
    action: z.literal("rename"),
    chat: idShape,
    title: z.string().trim().min(1).max(LIMITS.title),
  }),
  z.object({ action: z.literal("remove"), chat: idShape }),
  z.object({
    action: z.literal("take"),
    message,
    card,
    edited: changeShape.optional(),
  }),
  z.object({ action: z.literal("decline"), message, card }),
])

/** Chatting with Pika about money. What is said is kept in the person's own database. */
export const POST = learningRoute(request, async (userId, input) => {
  switch (input.action) {
    case "send":
      return send(userId, input)
    case "read":
      return readScreenshot(userId, input)
    case "chats":
      return { chats: await money.readChats(userId) }
    case "messages":
      return { messages: await money.readMessages(userId, input.chat) }
    case "rename":
      return { chats: await money.renameChat(userId, input.chat, input.title) }
    case "remove":
      return { chats: await money.removeChat(userId, input.chat) }
    case "take":
      return money.takeCard(userId, input)
    case "decline":
      return money.declineCard(userId, input.message, input.card)
  }
})
