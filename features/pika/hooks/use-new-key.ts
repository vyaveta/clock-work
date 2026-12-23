"use client"

import { useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { toast } from "sonner"
import { turnOn } from "../lib/arrange"
import { readNeed } from "../services"
import type { PikaSetup } from "./use-pika-setup"

/**
 * After a key was added for a service, that service is used for what it was added for. Saving the key comes back to
 * `page` with `?use=think:gemini`.
 */
export function useNewKey(setup: PikaSetup, page: string) {
  const router = useRouter()
  const wanted = useSearchParams().get("use")
  const { loading, refreshing, save, now } = setup
  useEffect(() => {
    // What is known from before doesn't have the new key yet.
    if (!wanted || loading || refreshing) return
    router.replace(page, { scroll: false })
    const need = readNeed(wanted)
    if (!need) return
    const { job, service } = need
    const { settings } = now()
    save(
      job === "live"
        ? { live: { ...settings.live, on: true } }
        : { [job]: turnOn(job, settings[job], service.id) }
    )
    toast.success(`${service.name} is ready. Pika uses it now.`)
  }, [wanted, loading, refreshing, save, now, router, page])
}
