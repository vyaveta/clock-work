/** One list out of where someone is signed in and where push is turned on, and which of it reminders go to. Pure. */
import { describeDevice } from "@/features/profile/lib/device"
import type { DeviceChoice, QuestDevice } from "../types"

type SignIn = { id: string; userAgent: string | null; updatedAt: Date }
type PushAddress = {
  id: string
  /** The sign-in it belongs to, as far as we know. */
  sessionId: string | null
  userAgent: string | null
  createdAt: Date
}

/** Whether reminders go there. Before anything was chosen they go to every device. */
export const picks = (
  choice: DeviceChoice | undefined,
  { session, subscription }: Pick<QuestDevice, "session" | "subscription">
) =>
  !choice ||
  choice.all ||
  (session !== null && choice.sessions.includes(session)) ||
  (subscription !== null && choice.subscriptions.includes(subscription))

/**
 * Push addresses from before sign-ins were noted, by the sign-in they most likely belong to: where there is one of
 * each with the same name, it is taken for one device. It is known for sure as soon as Clock Work is opened there.
 */
function likely(signIns: SignIn[], push: PushAddress[]) {
  const nameOf = ({ userAgent }: Pick<SignIn, "userAgent">) =>
    describeDevice(userAgent).name
  const silent = Map.groupBy(
    signIns.filter(({ id }) => !push.some(({ sessionId }) => sessionId === id)),
    nameOf
  )
  const loose = Map.groupBy(
    push.filter(({ sessionId, userAgent }) => !sessionId && userAgent),
    nameOf
  )
  return new Map(
    [...loose].flatMap(([name, addresses]): [string, string][] => {
      const found = silent.get(name) ?? []
      return found.length === 1 && addresses.length === 1
        ? [[found[0].id, addresses[0].id]]
        : []
    })
  )
}

/** The one they are looking at first, and then the one that was used last. */
export function listDevices(
  signIns: SignIn[],
  push: PushAddress[],
  choice: DeviceChoice | undefined,
  /** The sign-in that is asking. */
  current: string
): QuestDevice[] {
  // The browser that is asking knows for itself whether push is on.
  const guessed = likely(
    signIns.filter(({ id }) => id !== current),
    push
  )
  const addressOf = (session: string) =>
    push.find(({ sessionId }) => sessionId === session)?.id ??
    guessed.get(session) ??
    null
  const here = new Set(signIns.map(({ id }) => id))
  const paired = new Set(guessed.values())
  const devices = [
    ...signIns.map(({ id, userAgent, updatedAt }) => ({
      session: id,
      subscription: addressOf(id),
      ...describeDevice(userAgent),
      current: id === current,
      push: addressOf(id) !== null,
      lastActive: updatedAt,
    })),
    // Turned on before sign-ins were noted, or the sign-in has run out: a message still arrives there.
    ...push
      .filter(
        ({ id, sessionId }) =>
          !paired.has(id) && (!sessionId || !here.has(sessionId))
      )
      .map(({ id, userAgent, createdAt }) => ({
        session: null,
        subscription: id,
        ...describeDevice(userAgent),
        ...(userAgent ? {} : { name: "Another browser" }),
        current: false,
        push: true,
        lastActive: createdAt,
      })),
  ]
  return devices
    .map((device): QuestDevice => {
      const chosen = picks(choice, device)
      return {
        ...device,
        chosen,
        isNew:
          choice !== undefined &&
          !chosen &&
          device.session !== null &&
          !choice.known.includes(device.session),
      }
    })
    .sort(
      (a, b) =>
        Number(b.current) - Number(a.current) ||
        b.lastActive.getTime() - a.lastActive.getTime()
    )
}

/** What is saved when someone chooses: only devices of their own count, whatever was asked for. */
export function choiceOf(
  wanted: Pick<DeviceChoice, "all" | "sessions" | "subscriptions">,
  signIns: Pick<SignIn, "id">[],
  push: Pick<PushAddress, "id" | "sessionId">[]
): DeviceChoice {
  const known = signIns.map(({ id }) => id)
  return {
    all: wanted.all,
    sessions: known.filter((id) => wanted.sessions.includes(id)),
    // The address as well: it stays the right device when someone signs in anew there.
    subscriptions: push
      .filter(
        ({ id, sessionId }) =>
          wanted.subscriptions.includes(id) ||
          (sessionId !== null && wanted.sessions.includes(sessionId))
      )
      .map(({ id }) => id),
    known,
  }
}
