"use client"

import { useEffect, useState } from "react"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import type { AiProvider } from "@/features/campaigns/ai-choice"
import type { CampaignCredential } from "@/features/campaigns/types"

type Model = { id: string; displayName: string }

export const PROVIDERS: Record<AiProvider, string> = { gemini: "Gemini", groq: "Groq" }
// A select item can't have an empty value, so the server's own key is named.
const SERVER_KEY = "server"

// Last model used per provider, else a capable general model, else the first listed.
const pickModel = (provider: AiProvider, models: Model[]) => {
  const saved = typeof window === "undefined" ? null : localStorage.getItem(`campaign-model-${provider}`)
  const preferred = provider === "groq" ? /gpt-oss-120b|llama.*70b/ : /gemini-\d.*flash$/
  return (models.find((option) => option.id === saved) ?? models.find((option) => preferred.test(option.id)) ?? models[0])?.id ?? ""
}

/**
 * Which AI writes the emails: the provider, one of the person's saved keys (or the app's own) and a model. Models come
 * from the chosen key; what was loaded is kept with the key it was loaded for, so after a change the old list is not
 * shown while the new one is on its way.
 */
export function useAiChoice(credentials: CampaignCredential[]) {
  const [provider, setProvider] = useState<AiProvider>(credentials[0]?.type === "GROQ" ? "groq" : "gemini")
  const options = credentials.filter((credential) => credential.type === provider.toUpperCase())
  const [credentialId, setCredentialId] = useState(options[0]?.id ?? "")
  const [loaded, setLoaded] = useState<{ key: string; models: Model[]; error: string } | null>(null)
  const [picked, setPicked] = useState<{ key: string; id: string } | null>(null)

  const key = `${provider}:${credentialId}`
  useEffect(() => {
    const controller = new AbortController()
    const query = credentialId ? `?credentialId=${encodeURIComponent(credentialId)}` : ""
    fetch(`/api/${provider}/models${query}`, { signal: controller.signal })
      .then(async (response) => {
        const result = await response.json() as { models?: Model[]; error?: string }
        if (!response.ok) throw new Error(result.error || "Could not load models.")
        setLoaded({ key, models: result.models ?? [], error: "" })
      })
      .catch((error: unknown) => {
        if (error instanceof Error && error.name !== "AbortError") setLoaded({ key, models: [], error: error.message })
      })
    return () => controller.abort()
  }, [provider, credentialId, key])
  const current = loaded?.key === key ? loaded : null
  const models = current?.models ?? []
  const modelError = current?.error ?? ""
  // The model the person chose for this key if it is still listed, else the remembered or a capable default.
  const model = picked?.key === key && models.some((option) => option.id === picked.id) ? picked.id : pickModel(provider, models)
  const modelName = models.find((option) => option.id === model)?.displayName

  return {
    provider,
    switchProvider: (next: AiProvider) => {
      setProvider(next)
      setCredentialId(credentials.find((credential) => credential.type === next.toUpperCase())?.id ?? "")
    },
    /** The saved keys for the chosen provider. */
    options,
    credentialId,
    setCredentialId,
    models,
    modelError,
    model,
    setModel: (id: string) => setPicked({ key, id }),
    /** A few words for a button: the model, or why there is none yet. */
    summary: modelName ?? (modelError ? "Choose a key" : "Loading models…"),
    /** Remembers the model for next time. */
    remember: () => localStorage.setItem(`campaign-model-${provider}`, model),
  }
}

export type AiChoice = ReturnType<typeof useAiChoice>

/** The three pickers: provider, key and model. `idPrefix` keeps their ids apart when two sets are on one page. */
export function AiChoiceFields({ choice, idPrefix }: { choice: AiChoice; idPrefix: string }) {
  return (
    <>
      <div className="space-y-1.5">
        <p className="text-sm font-medium">Provider</p>
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          spacing={0}
          className="w-full"
          value={choice.provider}
          onValueChange={(value) => value && choice.switchProvider(value as AiProvider)}
          aria-label="AI provider"
        >
          {(Object.keys(PROVIDERS) as AiProvider[]).map((id) => (
            <ToggleGroupItem key={id} value={id} className="flex-1">{PROVIDERS[id]}</ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <div className="space-y-1.5">
        <label htmlFor={`${idPrefix}-key`} className="text-sm font-medium">API key</label>
        <Select value={choice.credentialId || SERVER_KEY} onValueChange={(value) => choice.setCredentialId(value === SERVER_KEY ? "" : value)}>
          <SelectTrigger id={`${idPrefix}-key`} className="w-full">
            <SelectValue data-pika="private" />
          </SelectTrigger>
          <SelectContent data-pika="private" position="popper" className="max-w-[min(24rem,calc(100vw-2rem))]">
            {choice.options.map((credential) => <SelectItem key={credential.id} value={credential.id}>{credential.name}</SelectItem>)}
            <SelectItem value={SERVER_KEY}>App key (server)</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5">
        <label htmlFor={`${idPrefix}-model`} className="text-sm font-medium">Model</label>
        <Select value={choice.model || undefined} onValueChange={choice.setModel} disabled={!choice.models.length}>
          <SelectTrigger id={`${idPrefix}-model`} className="w-full">
            <SelectValue placeholder={choice.modelError ? "Models unavailable" : "Loading models…"} />
          </SelectTrigger>
          <SelectContent position="popper" className="max-w-[min(24rem,calc(100vw-2rem))]">
            {choice.models.map((option) => <SelectItem key={option.id} value={option.id}>{option.displayName}</SelectItem>)}
          </SelectContent>
        </Select>
        {choice.modelError && <p className="text-xs text-destructive">{choice.modelError}</p>}
      </div>
    </>
  )
}
