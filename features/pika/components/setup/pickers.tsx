"use client"

import { useId, useSyncExternalStore, type ReactNode } from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { fetchModels } from "@/features/learning/components/ai-picker"
import type { ProviderId } from "@/features/learning/types"
import { useTRPC } from "@/trpc/client"
import { onDeviceVoices, voicesFor } from "../../client/browser-voice"
import type { SavedKey } from "../../lib/chain"
import type { Job, Service } from "../../services"
import type { Slot } from "../../settings"

/** A select item can't be empty, so "whatever suits" has a name. */
const AUTO = "auto"

type Choice = { id: string; name: string; about?: string }

function Pick({
  label,
  value,
  choices,
  auto,
  onChange,
  loading,
  problem,
  hint,
  personal,
}: {
  label: string
  value: string | null
  choices: Choice[]
  /** What it is when nothing is picked. Left out: something has to be picked. */
  auto?: string
  onChange: (value: string | null) => void
  loading?: boolean
  problem?: string | null
  hint?: ReactNode
  /** An AI isn't told what there is to pick from. */
  personal?: boolean
}) {
  const id = useId()
  const mark = personal ? "private" : undefined
  // One that was picked before, and isn't offered (any more), is still what is set.
  const known = value === null || choices.some((choice) => choice.id === value)
  const all = known ? choices : [{ id: value, name: value }, ...choices]
  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </Label>
      <Select
        value={value ?? (auto ? AUTO : "")}
        onValueChange={(next) => onChange(next === AUTO ? null : next)}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue
            data-pika={mark}
            placeholder={loading ? "Loading…" : `Pick a ${label.toLowerCase()}`}
          />
        </SelectTrigger>
        <SelectContent position="popper" className="max-h-72" data-pika={mark}>
          {auto && <SelectItem value={AUTO}>{auto}</SelectItem>}
          {all.map((choice) => (
            <SelectItem key={choice.id} value={choice.id}>
              {choice.name}
              {choice.about && (
                <span className="text-muted-foreground">{choice.about}</span>
              )}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {problem ? (
        <p className="text-xs text-destructive">{problem}</p>
      ) : (
        hint && <p className="text-xs text-muted-foreground">{hint}</p>
      )}
    </div>
  )
}

export type Change = (update: Partial<Slot>) => void

export function KeyPicker({
  service,
  keys,
  used,
  onChange,
}: {
  service: Service
  keys: SavedKey[]
  used: SavedKey
  onChange: Change
}) {
  const fitting = keys.filter((key) => key.type === service.credential)
  return (
    <Pick
      label="Key"
      personal
      value={used.id}
      choices={fitting.map((key) => ({
        id: key.id,
        name: key.name,
        about: key.hint,
      }))}
      // Another account has other voices and models.
      onChange={(credentialId) =>
        onChange({ credentialId, voice: null, model: null })
      }
      hint={
        <Link
          href={`/credentials/${used.id}`}
          className="underline-offset-4 hover:underline"
        >
          Change or check this key
        </Link>
      }
    />
  )
}

/** An AI's models come from the service itself; for hearing and speaking there are only a few that fit. */
export function ModelPicker({
  job,
  service,
  slot,
  keyId,
  onChange,
}: {
  job: Job
  service: Service
  slot: Slot
  keyId: string | null
  onChange: Change
}) {
  const thinks = job === "think"
  const listed = useQuery({
    queryKey: ["learning-models", service.id, keyId],
    queryFn: () => fetchModels(service.id as ProviderId, keyId),
    enabled: thinks,
    staleTime: 5 * 60_000,
    retry: false,
  })
  const [usual] = service.models ?? []
  if (!thinks) {
    if ((service.models?.length ?? 0) < 2) return null
    return (
      <Pick
        label="Model"
        value={slot.model ?? usual.id}
        choices={service.models!}
        onChange={(model) => onChange({ model })}
      />
    )
  }
  const models = listed.data ?? []
  // Some lists hold both: the ones that cost nothing come first, and say so.
  const mixed = models.some((model) => model.freeTier)
  const choices = models
    .map((model) => ({
      id: model.id,
      name: model.displayName || model.id,
      about: mixed && model.freeTier ? "Free" : undefined,
    }))
    .sort((a, b) => Number(Boolean(b.about)) - Number(Boolean(a.about)))
  return (
    <Pick
      label="Model"
      value={slot.model}
      auto={usual && `Usual (${usual.name})`}
      choices={choices}
      onChange={(model) => onChange({ model })}
      loading={listed.isLoading}
      problem={listed.error?.message}
      hint={usual ? "A quick one is best for talking." : undefined}
    />
  )
}

const voiceNames = new WeakMap<object, Choice[]>()
let known: { language: string; voices: SpeechSynthesisVoice[] } | null = null

/** The device's voices for a language. The same list while nothing changes, as React expects. */
function deviceChoices(language: string): Choice[] {
  const voices = voicesFor(language)
  const same =
    known?.language === language &&
    known.voices.length === voices.length &&
    known.voices.every((voice, index) => voice === voices[index])
  if (!same) known = { language, voices }
  const list = known!.voices
  if (!voiceNames.has(list))
    voiceNames.set(
      list,
      list.map((voice) => ({
        id: voice.voiceURI,
        name: voice.name,
        about: voice.localService ? undefined : "Online",
      }))
    )
  return voiceNames.get(list)!
}
const NONE: Choice[] = []

export function VoicePicker({
  service,
  slot,
  keyId,
  language,
  onChange,
}: {
  service: Service
  slot: Slot
  keyId: string | null
  language: string
  onChange: Change
}) {
  const trpc = useTRPC()
  const device = useSyncExternalStore(
    onDeviceVoices,
    () => (service.voices === "device" ? deviceChoices(language) : NONE),
    () => NONE
  )
  const account = useQuery({
    ...trpc.pika.voices.queryOptions({
      service: service.id === "google" ? "google" : "elevenlabs",
      credentialId: keyId,
      language: service.id === "google" ? language : "",
    }),
    enabled: service.voices === "account" && keyId !== null,
    staleTime: 5 * 60_000,
  })
  if (!service.voices) return null
  const props = {
    label: "Voice",
    value: slot.voice,
    onChange: (voice: string | null) => onChange({ voice }),
  }
  if (service.voices === "device")
    return (
      <Pick {...props} auto="The best one for your language" choices={device} />
    )
  if (service.voices === "account")
    return (
      <Pick
        {...props}
        auto={
          service.id === "google"
            ? "Aoede, in your language"
            : "The first in your account"
        }
        choices={account.data?.voices ?? []}
        loading={account.isLoading}
        problem={
          account.data?.problem ??
          (account.isError ? "The voices could not be loaded." : null)
        }
      />
    )
  const [usual] = service.voices
  return (
    <Pick {...props} value={slot.voice ?? usual.id} choices={service.voices} />
  )
}
