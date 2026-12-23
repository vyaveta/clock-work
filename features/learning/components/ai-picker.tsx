"use client"

import { useState, useSyncExternalStore } from "react"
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
import { useCredentialsByType } from "@/features/credentials/hooks/use-credentials"
import { LEARNING_AI, PROVIDER_IDS, defaultModel } from "../ai-providers"
import type { AiSettings, ProviderId } from "../types"

const STORAGE = "learning-ai"
// A select item can't have an empty value, so the app's own key is named.
const SERVER_KEY = "server"

type Model = { id: string; displayName?: string; freeTier?: boolean }

const never = () => () => {}

/** The AI chosen last time, read only in the browser. */
function useRemembered(): AiSettings | null {
  const raw = useSyncExternalStore(
    never,
    () => localStorage.getItem(STORAGE),
    () => null
  )
  try {
    const value = JSON.parse(raw ?? "null") as AiSettings | null
    return value && value.provider in LEARNING_AI ? value : null
  } catch {
    return null
  }
}

/** The models a service offers for a key. Also used by Pika's setup page. */
export async function fetchModels(
  provider: ProviderId,
  credentialId: string | null
): Promise<Model[]> {
  const query = credentialId
    ? `?credentialId=${encodeURIComponent(credentialId)}`
    : ""
  const response = await fetch(`/api/${provider}/models${query}`)
  const result = await response.json().catch(() => null)
  if (!response.ok)
    throw new Error(result?.error || "Could not load the models.")
  return result?.models ?? []
}

/**
 * Which AI writes for a plan: the service, one of the person's saved keys (or the app's own, where it has one) and a
 * model. `saved` is what a plan already uses; a new one starts from what was chosen last.
 */
export function useLearningAi(saved?: AiSettings) {
  const remembered = useRemembered()
  const [chosenProvider, setProvider] = useState<ProviderId | null>(null)
  const provider =
    chosenProvider ?? saved?.provider ?? remembered?.provider ?? "gemini"
  const info = LEARNING_AI[provider]

  const credentials = useCredentialsByType(info.credentialType)
  const keys = credentials.data ?? []
  const [chosenKey, setChosenKey] = useState<{
    provider: ProviderId
    id: string | null
  } | null>(null)
  const wanted =
    chosenKey?.provider === provider
      ? chosenKey.id
      : saved?.provider === provider
        ? saved.credentialId
        : remembered?.provider === provider
          ? remembered.credentialId
          : undefined
  // The wanted key while it exists; else the newest saved one; else the app's own.
  const credentialId =
    wanted === null && info.serverKey
      ? null
      : (keys.find((key) => key.id === wanted)?.id ?? keys[0]?.id ?? null)

  const models = useQuery({
    queryKey: ["learning-models", provider, credentialId],
    queryFn: () => fetchModels(provider, credentialId),
    enabled:
      !credentials.isLoading &&
      (Boolean(credentialId) || info.serverKey || !info.listNeedsCredential),
    staleTime: 5 * 60_000,
    retry: false,
  })
  // The app's Gemini key is only for the models that cost nothing.
  const offered = (models.data ?? []).filter(
    (model) => provider !== "gemini" || credentialId || model.freeTier
  )

  const key = `${provider}:${credentialId}`
  const [picked, setPicked] = useState<{ key: string; id: string } | null>(null)
  const preferred =
    picked?.key === key
      ? picked.id
      : saved?.provider === provider
        ? saved.model
        : remembered?.provider === provider
          ? remembered.model
          : ""
  const model = offered.some((item) => item.id === preferred)
    ? preferred
    : defaultModel(provider, offered)

  const needsKey = !info.serverKey && !credentials.isLoading && !credentialId
  const settings: AiSettings | null =
    model && (info.serverKey || credentialId)
      ? { provider, model, credentialId }
      : null

  return {
    provider,
    info,
    setProvider,
    keys,
    loadingKeys: credentials.isLoading,
    credentialId,
    setCredentialId: (id: string | null) => setChosenKey({ provider, id }),
    models: offered,
    loadingModels: models.isLoading || credentials.isLoading,
    modelError: models.error?.message ?? "",
    model,
    setModel: (id: string) => setPicked({ key, id }),
    needsKey,
    settings,
    /** Starts from this choice next time. */
    remember: () => {
      if (settings) localStorage.setItem(STORAGE, JSON.stringify(settings))
    },
  }
}

export type LearningAi = ReturnType<typeof useLearningAi>

export function AiPicker({
  ai,
  idPrefix,
}: {
  ai: LearningAi
  idPrefix: string
}) {
  return (
    <div className="space-y-2">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-provider`}>AI</Label>
          <Select
            value={ai.provider}
            onValueChange={(value) =>
              value && ai.setProvider(value as ProviderId)
            }
          >
            <SelectTrigger id={`${idPrefix}-provider`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              {PROVIDER_IDS.map((id) => (
                <SelectItem key={id} value={id}>
                  {LEARNING_AI[id].label}
                  {LEARNING_AI[id].paid ? " (paid)" : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-key`}>API key</Label>
          <Select
            value={ai.credentialId ?? (ai.info.serverKey ? SERVER_KEY : "")}
            onValueChange={(value) =>
              value && ai.setCredentialId(value === SERVER_KEY ? null : value)
            }
            disabled={!ai.keys.length && !ai.info.serverKey}
          >
            <SelectTrigger id={`${idPrefix}-key`} className="w-full">
              <SelectValue
                data-pika="private"
                placeholder={
                  ai.loadingKeys ? "Loading keys…" : "No key saved yet"
                }
              />
            </SelectTrigger>
            <SelectContent
              data-pika="private"
              position="popper"
              className="max-w-[min(24rem,calc(100vw-2rem))]"
            >
              {ai.keys.map((key) => (
                <SelectItem key={key.id} value={key.id}>
                  {key.name}
                </SelectItem>
              ))}
              {ai.info.serverKey && (
                <SelectItem value={SERVER_KEY}>App key (server)</SelectItem>
              )}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-model`}>Model</Label>
          <Select
            value={ai.model}
            onValueChange={(value) => value && ai.setModel(value)}
            disabled={!ai.models.length}
          >
            <SelectTrigger id={`${idPrefix}-model`} className="w-full">
              <SelectValue
                placeholder={
                  ai.loadingModels
                    ? "Loading models…"
                    : ai.needsKey
                      ? "Add a key first"
                      : "No models"
                }
              />
            </SelectTrigger>
            <SelectContent
              position="popper"
              className="max-w-[min(28rem,calc(100vw-2rem))]"
            >
              {ai.models.map((model) => (
                <SelectItem key={model.id} value={model.id}>
                  {model.displayName || model.id}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        {ai.info.note}{" "}
        {ai.needsKey && (
          <Link
            href={`/credentials/new?type=${ai.info.credentialType}&from=step`}
            target="_blank"
            className="font-medium text-foreground underline underline-offset-2"
          >
            Add a {ai.info.label} key
          </Link>
        )}
      </p>
      {ai.modelError && !ai.needsKey && (
        <p className="text-xs text-destructive">{ai.modelError}</p>
      )}
    </div>
  )
}
