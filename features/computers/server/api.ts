import "server-only"
import type z from "zod"
import {
  CONTRACT,
  CONTRACT_HEADER,
  finishRequest,
  linkRequest,
  MAX_RESULT_BYTES,
  nextRequest,
  stopRequest,
  viewerRequest,
  type SocketAnswer,
} from "../protocol"
import { isTicketOf } from "@/features/live-browser/ticket"
import {
  computerOf,
  linkComputer,
  nextTasks,
  roomForListener,
  stopComputer,
  unlinkComputer,
} from "./computers"
import { ComputerError } from "./error"
import { listeningAddress } from "./live"
import { finishTask } from "./tasks"

/**
 * What the program on someone's computer asks of the app: POST /api/computer/<action>. Every request but the first
 * carries the computer's own key, which says whose computer it is; nothing in a request can say otherwise.
 */

const SMALL = 20_000

/** The body as JSON, in the shape asked for. More than `max` bytes are refused without reading the rest. */
async function read<S extends z.ZodType>(
  request: Request,
  shape: S,
  max = SMALL
): Promise<z.infer<S>> {
  const tooBig = () => new ComputerError("That is too much at once.", 413)
  if (Number(request.headers.get("content-length")) > max) throw tooBig()
  const reader = request.body?.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const part = await reader?.read()
    if (!part || part.done) break
    size += part.value.byteLength
    if (size > max) {
      await reader?.cancel()
      throw tooBig()
    }
    chunks.push(part.value)
  }
  let value: unknown
  try {
    value = JSON.parse(Buffer.concat(chunks).toString("utf8"))
  } catch {
    value = undefined
  }
  const parsed = shape.safeParse(value)
  if (!parsed.success)
    throw new ComputerError("That request could not be read.", 400)
  return parsed.data
}

const ACTIONS: Record<string, (request: Request) => Promise<object>> = {
  link: async (request) => linkComputer(await read(request, linkRequest)),

  async next(request) {
    const computer = await computerOf(request)
    return nextTasks(computer, await read(request, nextRequest))
  },

  async socket(request): Promise<SocketAnswer> {
    const computer = await computerOf(request)
    return {
      url: (await roomForListener(computer.id))
        ? await listeningAddress(computer.id)
        : null,
    }
  },

  async finish(request) {
    const computer = await computerOf(request)
    await finishTask(
      computer,
      await read(request, finishRequest, MAX_RESULT_BYTES)
    )
    return {}
  },

  /** Whether whoever wants to see this computer's live browser is its owner (features/live-browser). */
  async viewer(request) {
    const computer = await computerOf(request)
    const { ticket } = await read(request, viewerRequest)
    if (!isTicketOf(computer.userId, ticket))
      throw new ComputerError(
        "The program on this computer belongs to another account, or this took too long. Try again.",
        400
      )
    return {}
  },

  async stop(request) {
    const computer = await computerOf(request)
    await stopComputer(computer, (await read(request, stopRequest)).session)
    return {}
  },

  /** Disconnected from the computer itself, instead of from Settings. */
  async unlink(request) {
    const computer = await computerOf(request)
    await unlinkComputer(computer.userId, computer.id)
    return {}
  },
}

export async function computerApi(action: string, request: Request) {
  const answer = (body: object, status = 200) =>
    Response.json(body, { status, headers: { "Cache-Control": "no-store" } })
  if (!Object.hasOwn(ACTIONS, action))
    return answer({ error: "There is nothing here." }, 404)
  try {
    if (request.headers.get(CONTRACT_HEADER) !== String(CONTRACT))
      throw new ComputerError(
        "The Clock Work program on this computer is too old, or too new, for this site. The command for the current one is in Clock Work, under Settings, Your computers.",
        426
      )
    return answer(await ACTIONS[action](request))
  } catch (error) {
    if (error instanceof ComputerError)
      return answer({ error: error.message }, error.status)
    console.error("A request from a computer failed", error)
    return answer({ error: "Something went wrong. Try again." }, 503)
  }
}
