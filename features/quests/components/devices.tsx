"use client"

import { useState, useSyncExternalStore } from "react"
import { formatDistanceToNowStrict } from "date-fns"
import {
  BellOffIcon,
  BellRingIcon,
  LaptopIcon,
  SendIcon,
  SmartphoneIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { Panel } from "@/features/learning/components/figures"
import type { PushDeviceState } from "@/features/notifications/hooks/use-push-device"
import { EVERY_DEVICE, only, type Devices } from "../hooks/use-devices"
import { useQuests } from "../hooks/use-quests"
import { listed } from "../lib/days"
import type { QuestDevice } from "../types"

const keyOf = ({ session, subscription }: QuestDevice) =>
  session ?? subscription ?? ""

function DeviceRow({
  device,
  checked,
  disabled,
  onChange,
}: {
  device: QuestDevice
  checked: boolean
  disabled?: boolean
  onChange: (on: boolean) => void
}) {
  const { session, name, mobile, current, push, lastActive } = device
  const id = `device-${keyOf(device)}`
  const Icon = mobile ? SmartphoneIcon : LaptopIcon
  const ago = formatDistanceToNowStrict(lastActive, { addSuffix: true })
  const used = current ? "This one" : `Used ${ago}`
  return (
    <li className="flex items-center gap-3 py-2">
      <Checkbox
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(on) => onChange(on === true)}
      />
      <Icon aria-hidden className="size-4.5 shrink-0 text-muted-foreground" />
      <Label htmlFor={id} className="block min-w-0 flex-1 leading-normal">
        <span className="block truncate text-sm font-medium">{name}</span>
        <span className="block text-xs font-normal text-muted-foreground">
          {session === null
            ? `Push was turned on ${ago}`
            : `${used} · push is ${push ? "on" : "off"}`}
        </span>
      </Label>
    </li>
  )
}

/* What someone answered "Not now" to stays away, in this browser. */

const LATER = "life-quests-push-later"
const later = new Set<() => void>()
const saidLater = () => {
  try {
    return localStorage.getItem(LATER) !== null
  } catch {
    return false
  }
}
const sayLater = () => {
  try {
    localStorage.setItem(LATER, "1")
  } catch {
    // Then it is asked again next time.
  }
  later.forEach((listener) => listener())
}
const useSaidLater = () =>
  useSyncExternalStore(
    (listener) => {
      later.add(listener)
      return () => {
        later.delete(listener)
      }
    },
    saidLater,
    () => true
  )

/** Someone is signed in on more than one device, and nobody has said yet which of them should ring. */
function WhichDevices({ devices, choose, choosing }: Devices) {
  const [left, setLeft] = useState<string[]>([])
  const picked = devices.filter((device) => !left.includes(keyOf(device)))
  const isAll = picked.length === devices.length
  return (
    <Panel
      title="Which devices should remind you?"
      hint={`You are signed in on ${devices.length} devices.`}
      className="border-primary/40"
    >
      <ul className="max-h-72 overflow-y-auto">
        {devices.map((device) => {
          const key = keyOf(device)
          return (
            <DeviceRow
              key={key}
              device={device}
              checked={!left.includes(key)}
              onChange={(on) =>
                setLeft(on ? left.filter((one) => one !== key) : [...left, key])
              }
            />
          )
        })}
      </ul>
      <Button
        size="sm"
        className="mt-2"
        disabled={!picked.length || choosing}
        onClick={() => choose(isAll ? EVERY_DEVICE : only(picked))}
      >
        {isAll
          ? "All of them"
          : picked.length === 1
            ? "Only this one"
            : `Only these ${picked.length || ""}`}
      </Button>
      <p className="mt-2 text-xs text-muted-foreground">
        You can change it in Settings at any time.
      </p>
    </Panel>
  )
}

/** Someone signed in on another device after they chose. */
function NewDevice({ devices, choose, choosing }: Devices) {
  const fresh = devices.filter(({ isNew }) => isNew)
  const chosen = devices.filter((device) => device.chosen)
  const isOne = fresh.length === 1
  return (
    <Panel
      title={isOne ? "You signed in on a new device" : "You have new devices"}
      hint={`Should ${listed([...new Set(fresh.map(({ name }) => name))])} remind you of your quests as well?`}
      className="border-primary/40"
    >
      <div className="flex gap-2">
        <Button
          size="sm"
          disabled={choosing}
          onClick={() => choose(only([...chosen, ...fresh]))}
        >
          Yes
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={choosing}
          onClick={() => choose(only(chosen))}
        >
          No
        </Button>
      </div>
    </Panel>
  )
}

/** Reminders only ring where push is on. */
function TurnOnPush({ push }: Devices) {
  const isPhone = push.state.kind === "unsupported"
  return (
    <Panel
      title="Let your quests remind you"
      hint={
        isPhone
          ? "On an iPhone or iPad this works once Clock Work is on your Home Screen: tap Share, then Add to Home Screen, and open it from there."
          : "You get a message on this device when something is due, even when Clock Work isn't open."
      }
      className="border-primary/40"
    >
      <div className="flex gap-2">
        {!isPhone && (
          <Button
            size="sm"
            data-pika="theirs"
            disabled={push.busy !== null}
            onClick={() => void push.turnOn()}
          >
            {push.busy === "on" ? <Spinner /> : <BellRingIcon />}
            Turn on
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={sayLater}>
          {isPhone ? "Got it" : "Not now"}
        </Button>
      </div>
    </Panel>
  )
}

/** One question about reminders at a time, and none when there is nothing to ask. */
export function DeviceQuestion() {
  const { devices } = useQuests()
  const notNow = useSaidLater()
  const { devices: all, choice, push } = devices
  if (choice === null && all.length > 1) return <WhichDevices {...devices} />
  if (all.some(({ isNew }) => isNew)) return <NewDevice {...devices} />
  const { state } = push
  const here = all.find(({ current }) => current)
  const canAsk =
    state.kind === "off" || (state.kind === "unsupported" && state.installFirst)
  return canAsk && here?.chosen && !notNow ? <TurnOnPush {...devices} /> : null
}

/* Settings */

function sayPush(state: PushDeviceState): string {
  switch (state.kind) {
    case "checking":
      return "Checking this browser…"
    case "server-off":
      return "Push isn't set up on this server, so reminders only show under Notifications."
    case "unsupported":
      return state.installFirst
        ? "On an iPhone or iPad this works once Clock Work is on your Home Screen: tap Share, then Add to Home Screen, and open it from there."
        : "This browser can't show push messages. Reminders still show under Notifications."
    case "blocked":
      return "Messages are blocked for this site. Allow them in your browser's site settings, then come back to this page."
    case "off":
      return "Off. Your browser asks for permission when you turn it on."
    case "on":
      return "On. Reminders arrive here even when Clock Work isn't open."
  }
}

/** Chosen, but push is off there. */
function saySilent(silent: QuestDevice[]): string {
  const [first] = silent
  if (silent.length > 1)
    return `Push is off on ${silent.length} of these devices. Open Clock Work there and turn it on, so they can ring.`
  return first.current
    ? "Push is off on this device, so it doesn't ring yet."
    : `Push is off on ${first.name}. Open Clock Work there and turn it on, so it can ring.`
}

/** Push on this device, and which devices get reminders. */
export function DevicesPanel() {
  const { devices: all } = useQuests()
  const { push, devices, choice, loading, error, refetch, choose } = all
  const { state, busy, turnOn, turnOff, sendTest } = push
  const isEvery = choice !== "some"
  const chosen = devices.filter((device) => device.chosen)
  const silent = chosen.filter((device) => !device.push)
  return (
    <Panel
      title="Devices"
      hint="Where reminders ring. They always show under Notifications as well."
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="min-w-0 flex-1 basis-52">
            <p className="text-sm font-medium">Push on this device</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {sayPush(state)}
            </p>
          </div>
          {state.kind === "off" && (
            <Button
              size="sm"
              data-pika="theirs"
              disabled={busy !== null}
              onClick={() => void turnOn()}
            >
              {busy === "on" ? <Spinner /> : <BellRingIcon />}
              Turn on
            </Button>
          )}
          {state.kind === "on" && (
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={busy !== null}
                onClick={() => void sendTest()}
              >
                {busy === "test" ? <Spinner /> : <SendIcon />}
                Send a test
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={busy !== null}
                onClick={() => void turnOff()}
              >
                {busy === "off" ? <Spinner /> : <BellOffIcon />}
                Turn off
              </Button>
            </div>
          )}
        </div>
        {loading ? (
          <div aria-busy="true" className="space-y-2">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
          </div>
        ) : error ? (
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <p className="min-w-0 flex-1">
              Your devices couldn&apos;t be loaded.
            </p>
            <Button size="sm" variant="outline" onClick={() => void refetch()}>
              Try again
            </Button>
          </div>
        ) : (
          <div className="border-t pt-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <Label htmlFor="every-device">Every device</Label>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Also those you sign in on later. Turn it off to choose.
                </p>
              </div>
              <Switch
                id="every-device"
                checked={isEvery}
                onCheckedChange={(on) =>
                  choose(on ? EVERY_DEVICE : only(devices))
                }
              />
            </div>
            <ul className="mt-2 max-h-80 overflow-y-auto">
              {devices.map((device) => (
                <DeviceRow
                  key={keyOf(device)}
                  device={device}
                  checked={device.chosen}
                  disabled={isEvery}
                  onChange={(on) =>
                    choose(
                      only(
                        on
                          ? [...chosen, device]
                          : chosen.filter((one) => one !== device)
                      )
                    )
                  }
                />
              ))}
            </ul>
            <p className="mt-2 text-xs text-muted-foreground">
              {!chosen.length
                ? "None is chosen, so reminders only show under Notifications."
                : silent.length
                  ? saySilent(silent)
                  : "All of them can ring."}
            </p>
          </div>
        )}
      </div>
    </Panel>
  )
}
