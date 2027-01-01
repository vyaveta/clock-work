import z from "zod"
import { isTimeZone } from "@/features/executions/components/google-calendar/time"
import { isPlausibleToday } from "@/features/learning/lib/dates"
import { learningRoute } from "@/features/learning/server/route"
import {
  currencyShape,
  idShape,
  payeeShape,
  paymentShape,
} from "@/features/money/lib/shapes"
import { LIMITS } from "@/features/money/options"
import * as money from "@/features/money/server/service"

// A database on a free plan can take a few seconds to wake up.
export const maxDuration = 60

const today = z
  .string()
  .refine(isPlausibleToday, "Check the date and time of your device.")
const payment = { today, draft: paymentShape }
/** Nobody paid in the future. Their own day counts, not the server's. */
const isPaid = ({ today, draft }: { today: string; draft: { day: string } }) =>
  draft.day <= today
const LATER = { message: "That day is still to come.", path: ["draft", "day"] }

const request = z.union([
  z.object({
    action: z.literal("open"),
    currency: currencyShape.nullable(),
    zone: z.string().max(60).refine(isTimeZone, "That is not a time zone."),
  }),
  z.object({ action: z.literal("add-payee"), draft: payeeShape }),
  z.object({
    action: z.literal("edit-payee"),
    id: idShape,
    draft: payeeShape,
  }),
  z.object({ action: z.literal("remove-payee"), id: idShape }),
  z.object({ action: z.literal("restore-payee"), id: idShape }),
  z
    .object({
      action: z.literal("add-payment"),
      ...payment,
      image: z
        .object({
          type: z.string().max(40),
          data: z.base64().max(Math.ceil(LIMITS.image * 1.4)),
        })
        .nullable(),
    })
    .refine(isPaid, LATER),
  z
    .object({ action: z.literal("edit-payment"), id: idShape, ...payment })
    .refine(isPaid, LATER),
  z.object({ action: z.literal("remove-payment"), id: idShape }),
  z.object({ action: z.literal("restore-payment"), id: idShape }),
  z.object({ action: z.literal("currency"), currency: currencyShape }),
  z.object({ action: z.literal("database"), id: z.string().min(1).max(100) }),
])

/** Everything about someone's payments, which are in their own database. */
export const POST = learningRoute(request, async (userId, input) => {
  switch (input.action) {
    case "open":
      return money.openMoney(userId, input)
    case "add-payee":
      return money.addPayee(userId, input.draft)
    case "edit-payee":
      return money.editPayee(userId, input.id, input.draft)
    case "remove-payee":
      return money.removePayee(userId, input.id)
    case "restore-payee":
      return money.restorePayee(userId, input.id)
    case "add-payment":
      return money.addPayment(
        userId,
        input.draft,
        input.image && { upload: input.image }
      )
    case "edit-payment":
      return money.editPayment(userId, input.id, input.draft)
    case "remove-payment":
      return money.removePayment(userId, input.id)
    case "restore-payment":
      return money.restorePayment(userId, input.id)
    case "currency":
      return money.setCurrency(userId, input.currency)
    case "database":
      return money.useDatabase(userId, input.id)
  }
})
