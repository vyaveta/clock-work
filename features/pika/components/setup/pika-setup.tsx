"use client"

import { useState } from "react"
import { KeyRoundIcon, RotateCcwIcon, WandSparklesIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { CostBadge } from "@/features/credentials/components/cost-badge"
import { Section, Setting } from "@/features/settings/components/section"
import { useIsClient } from "@/hooks/use-is-client"
import { hurdleOf, speaksEnglish } from "../../client/hurdle"
import { hasKokoro, useKokoro } from "../../client/kokoro"
import { clearMissed, useMissed } from "../../client/missed"
import { openPanel } from "../../client/panel"
import { usePikaState } from "../../client/session"
import { useNewKey } from "../../hooks/use-new-key"
import { usePikaSetup, type PikaSetup } from "../../hooks/use-pika-setup"
import { arrangeAll, inUse } from "../../lib/arrange"
import { linkFor } from "../../lib/chain"
import { LANGUAGES, languageName } from "../../lib/languages"
import { serviceFor, type ListedJob } from "../../services"
import { modeOf, type PikaSettings } from "../../settings"
import { Abilities, Example } from "../abilities"
import { Orb } from "../orb"
import { ModePicker } from "./mode-picker"
import { KeyPicker, ModelPicker, VoicePicker } from "./pickers"
import { keyHref, ServiceList } from "./service-list"
import { ServiceLogo } from "./service-logo"
import Link from "next/link"

const JOBS: ListedJob[] = ["think", "listen", "speak"]

/** Offers to put every key someone has to use, while there are some that aren't. */
function UseMyKeys({ setup }: { setup: PikaSetup }) {
  const { settings, keys, save } = setup
  useKokoro()
  const arranged = arrangeAll(settings, keys, {
    english: speaksEnglish(settings.language),
    kokoro: hasKokoro(),
  })
  const idle = [
    ...new Set(
      JOBS.flatMap((job) => {
        const used = new Set(inUse(settings[job]).map((slot) => slot.service))
        return inUse(arranged[job])
          .filter((slot) => !used.has(slot.service))
          .map((slot) => serviceFor(job, slot.service)!)
          .filter((service) => service.credential)
          .map((service) => service.name.split(" ")[0])
      })
    ),
  ]
  if (!idle.length) return null
  const before: Partial<PikaSettings> = {
    think: settings.think,
    listen: settings.listen,
    speak: settings.speak,
  }
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card px-4 py-3 text-sm">
      <WandSparklesIcon className="size-4 shrink-0 text-primary" />
      <p className="min-w-0 flex-1 basis-64">
        You have keys Pika could use more:{" "}
        <span className="font-medium">{idle.join(", ")}</span>. It can put them
        in a good order for you, with the browser as what is left when all of
        them run out.
      </p>
      <Button
        size="sm"
        onClick={() => {
          save(arranged)
          toast.success("Your keys are set up", {
            action: { label: "Undo", onClick: () => save(before) },
          })
        }}
      >
        Set it up for me
      </Button>
    </div>
  )
}

/** Gemini Live, which does everything itself. */
function LiveSection({ setup }: { setup: PikaSetup }) {
  const { settings, keys, statuses, save, wake } = setup
  const slot = settings.live
  const link = linkFor("live", slot, { keys, statuses })
  if (!link) return null
  const { service, key } = link
  const hurdle = hurdleOf("live", link, settings.language)
  const change = (update: Partial<typeof slot>) =>
    save({ live: { ...slot, ...update } })
  return (
    <Section
      id="live"
      title="Live conversation"
      description="Pika listens, thinks and speaks at once, without a pause in between. The free tier gives you a few conversations a day; after that, Pika goes on with the services above."
    >
      <div className="flex flex-wrap items-center gap-3 px-5 py-4">
        <ServiceLogo service={service} />
        <div className="min-w-0 flex-1 basis-48">
          <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
            {service.name}
            <CostBadge cost={service.cost} />
          </p>
          <p
            className={
              hurdle
                ? "mt-0.5 text-xs text-amber-700 dark:text-amber-400"
                : "mt-0.5 text-xs text-muted-foreground"
            }
          >
            {hurdle ? hurdle.text : service.about}
          </p>
        </div>
        {hurdle?.kind === "key" && (
          <Button asChild size="sm" variant="outline">
            <Link href={keyHref("GEMINI", "live", service.id)}>
              <KeyRoundIcon />
              Add the key
            </Link>
          </Button>
        )}
        {hurdle?.kind === "resting" && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => wake("live", service.id)}
          >
            <RotateCcwIcon />
            Use it now
          </Button>
        )}
        <Switch
          checked={slot.on}
          onCheckedChange={(on) => change({ on })}
          aria-label="Use live conversations"
        />
      </div>
      {slot.on && key && (
        <div className="grid gap-4 px-5 py-4 sm:grid-cols-3">
          <KeyPicker
            service={service}
            keys={keys}
            used={key}
            onChange={change}
          />
          <ModelPicker
            job="live"
            service={service}
            slot={slot}
            keyId={key.id}
            onChange={change}
          />
          <VoicePicker
            service={service}
            slot={slot}
            keyId={key.id}
            language={settings.language}
            onChange={change}
          />
        </div>
      )}
      <p className="px-5 py-3 text-xs text-muted-foreground">{service.note}</p>
    </Section>
  )
}

const REPLIES: { id: PikaSettings["replies"]; label: string }[] = [
  { id: "voice", label: "When I talk" },
  { id: "always", label: "Always" },
  { id: "never", label: "Never" },
]

const BROWSERS = "browser"

function TalkingSection({ setup }: { setup: PikaSetup }) {
  const { settings, save } = setup
  const [speed, setSpeed] = useState<number | null>(null)
  const shown = speed ?? settings.speed
  const foreign = !speaksEnglish(settings.language)
  return (
    <Section
      id="talking"
      title="Talking with Pika"
      description="How it answers, and in which language."
    >
      <Setting
        label="Answer aloud"
        description="It always answers in writing as well."
      >
        <ToggleGroup
          type="single"
          variant="outline"
          spacing={0}
          value={settings.replies}
          onValueChange={(replies) => {
            if (replies) save({ replies: replies as PikaSettings["replies"] })
          }}
          aria-label="Answer aloud"
        >
          {REPLIES.map(({ id, label }) => (
            <ToggleGroupItem
              key={id}
              value={id}
              className="px-3 data-[state=on]:bg-primary/15 data-[state=on]:text-primary"
            >
              {label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Setting>
      <Setting
        label="Hands-free"
        htmlFor="pika-hands-free"
        description="Listens again after each answer, until you say nothing. The microphone is only ever on after you press the orb."
      >
        <Switch
          id="pika-hands-free"
          checked={settings.handsFree}
          onCheckedChange={(handsFree) => save({ handsFree })}
        />
      </Setting>
      <Setting
        label="Language"
        description={
          foreign && modeOf(settings) === "basic"
            ? "The built-in commands only understand English. With an AI connected, Pika understands this language too."
            : `What Pika listens for, and speaks. This browser is set to ${languageName(navigator.language)}.`
        }
      >
        <Select
          value={settings.language || BROWSERS}
          onValueChange={(language) =>
            save({ language: language === BROWSERS ? "" : language })
          }
        >
          <SelectTrigger aria-label="Language" className="w-60">
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper" className="max-h-72">
            <SelectItem value={BROWSERS}>
              This browser&apos;s language
            </SelectItem>
            {LANGUAGES.map(({ tag, name }) => (
              <SelectItem key={tag} value={tag}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Setting>
      <Setting label="Speed" description="How fast it speaks.">
        <div className="flex w-60 items-center gap-3">
          <Slider
            value={[shown]}
            min={0.7}
            max={1.5}
            step={0.05}
            onValueChange={([value]) => setSpeed(value)}
            onValueCommit={([value]) => {
              save({ speed: value })
              setSpeed(null)
            }}
            aria-label="Speaking speed"
          />
          <span className="w-10 shrink-0 text-right text-sm text-muted-foreground tabular-nums">
            {shown.toFixed(2).replace(/0$/, "")}×
          </span>
        </div>
      </Setting>
    </Section>
  )
}

/** What Pika could make nothing of, for people to see what to say instead. */
function MissedSection({ basic }: { basic: boolean }) {
  const missed = useMissed()
  if (!missed.length) return null
  return (
    <Section
      id="missed"
      title="What Pika didn't understand"
      description={
        basic
          ? "The built-in commands know a lot of phrases, but not these. With an AI connected they would work. This list stays on this device."
          : "Pika could make nothing of these. This list stays on this device."
      }
    >
      <div className="space-y-3 px-5 py-4">
        <ul className="flex flex-wrap gap-1.5" data-pika="private">
          {missed.slice(0, 12).map((words) => (
            <li key={words} className="max-w-full">
              <Example words={words} onPick={openPanel} />
            </li>
          ))}
        </ul>
        <Button variant="ghost" size="xs" onClick={clearMissed}>
          Clear the list
        </Button>
      </div>
    </Section>
  )
}

export function PikaSetupPage({ isAdmin }: { isAdmin: boolean }) {
  const inBrowser = useIsClient()
  const setup = usePikaSetup()
  const { phase } = usePikaState()
  useNewKey(setup, "/pika")
  const { loading, failed, ready, retry, settings } = setup

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-4">
        <Orb phase={phase} className="m-2 size-16 sm:size-20" />
        <div className="min-w-0 flex-1 basis-72">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Pika
          </h1>
          <p className="mt-1 max-w-xl text-sm text-muted-foreground">
            Your assistant in Clock Work. Tell it what to do, by typing or by
            talking, and it does it on the page in front of you.
          </p>
        </div>
        <div className="flex flex-col items-start gap-1.5">
          <Button onClick={() => openPanel()}>Talk to Pika</Button>
          <p className="text-xs text-muted-foreground [@media(pointer:coarse)]:hidden">
            or press <Kbd>Ctrl</Kbd> <Kbd>K</Kbd> anywhere
          </p>
        </div>
      </header>

      {!inBrowser || loading ? (
        <div className="space-y-6" role="status" aria-label="Loading">
          <div className="grid gap-3 md:grid-cols-3">
            {[0, 1, 2].map((card) => (
              <Skeleton key={card} className="h-36 rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-64 rounded-xl" />
        </div>
      ) : (
        <>
          {failed && (
            <div
              role="alert"
              className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm"
            >
              <p className="min-w-0 flex-1 basis-64">
                Your settings could not be loaded, so this shows how Pika starts
                out.
              </p>
              <Button size="sm" variant="outline" onClick={retry}>
                Try again
              </Button>
            </div>
          )}
          {!ready && (
            <p
              role="alert"
              className="rounded-xl border border-amber-500/40 bg-amber-500/5 px-4 py-3 text-sm"
            >
              Pika works, but what you choose here can&apos;t be saved yet: the
              app&apos;s database needs an update. Run{" "}
              <code className="font-mono text-xs">
                npx prisma migrate deploy
              </code>
              , then restart the app.
            </p>
          )}

          <ModePicker setup={setup} />
          <UseMyKeys setup={setup} />

          <ServiceList
            job="think"
            title="Thinking"
            description="Pika tries its built-in commands first, which is instant. Anything else goes to the first AI here. When it runs out, the next one takes over by itself."
            nothing="No AI is in use, so Pika sticks to its built-in commands. Add one below to ask for anything."
            setup={setup}
          />
          <ServiceList
            job="listen"
            title="Listening"
            description="Turns what you say into words. The first one that works is used, then the next."
            nothing="Nothing is in use, so Pika can't hear you. You can still type to it."
            setup={setup}
          />
          <ServiceList
            job="speak"
            title="Speaking"
            description="The voice Pika answers in. When one runs out, even halfway through an answer, the next one carries on."
            nothing="Nothing is in use, so Pika only answers in writing."
            setup={setup}
          />
          <LiveSection setup={setup} />
          <TalkingSection setup={setup} />
          <MissedSection basic={modeOf(settings) === "basic"} />
          <Section
            id="abilities"
            title="What you can say"
            description="These work without an AI, in your own words too. Pick one to try it."
          >
            <div className="px-5 py-4">
              <Abilities isAdmin={isAdmin} onPick={openPanel} />
            </div>
          </Section>
        </>
      )}
    </div>
  )
}
