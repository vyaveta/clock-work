/** Turning a voice message into words, with whichever of the person's services can. */
import { askToListen } from "@/features/pika/client/api"
import type { Setup } from "@/features/pika/hooks/use-pika-setup"
import type { PikaSetup } from "@/features/pika/hooks/use-pika-setup"
import { linkFor, ServiceError, type Link } from "@/features/pika/lib/chain"
import { MoneyProblem } from "./api"

/**
 * Who could hear it, in the person's order. The browser's own ears only work while someone talks, so a recording needs
 * one of the others. One that is not turned on for Pika's talks is used too, rather than none.
 */
export const hearersOf = ({ settings, keys, statuses }: Setup): Link[] =>
  [...settings.listen]
    .sort((a, b) => Number(b.on) - Number(a.on))
    .flatMap((slot) => {
      const link = linkFor("listen", slot, { keys, statuses })
      return link?.key && !link.problem ? [link] : []
    })

export async function hear(
  setup: PikaSetup,
  wav: Uint8Array<ArrayBuffer>
): Promise<string> {
  let last: unknown = null
  for (const link of hearersOf(setup.now()))
    try {
      return (
        await askToListen(link, wav, {
          // Which language it is, it hears by itself: people mix them in one sentence.
          language: "",
        })
      ).trim()
    } catch (error) {
      last = error
      if (error instanceof ServiceError)
        setup.noteFailure("listen", link, error.failure)
    }
  throw last instanceof ServiceError
    ? new MoneyProblem(last.failure.message, 0)
    : (last ??
        new MoneyProblem(
          "Nobody can listen right now. Write it instead, or try again in a minute.",
          0
        ))
}
