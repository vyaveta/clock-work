"use client"

import { useState, type MouseEvent } from "react"
import { useRouter } from "next/navigation"
import { useMutation } from "@tanstack/react-query"
import { Trash2Icon } from "lucide-react"
import { toast } from "sonner"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { Panel } from "@/features/learning/components/figures"
import { removeLanguage, type Settings } from "../client/api"
import { chooseVoice, useDeviceVoices, useVoice } from "../hooks/use-voice"
import type { Language } from "../lib/catalog"
import { LANGUAGES_PAGE } from "../lib/pages"
import { shortName } from "../lib/voices"
import type { CourseSummary } from "../types"
import { SayButton } from "./foreign"
import { LevelPicker, PerDayPicker } from "./level-picker"
import { MuteNote } from "./mute-note"

type Change = (settings: Settings) => void

function Toggle({
  id,
  label,
  hint,
  value,
  onChange,
}: {
  id: string
  label: string
  hint: string
  value: boolean
  onChange: (on: boolean) => void
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <Label htmlFor={id}>{label}</Label>
        <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>
      </div>
      <Switch id={id} checked={value} onCheckedChange={onChange} />
    </div>
  )
}

/** "Hello" is the first word of every language here, so it makes a good test. */
const HELLO: Record<string, string> = {
  zh: "你好",
  "zh-Hant": "你好",
  ja: "こんにちは",
}

function VoicePanel({ language }: { language: Language }) {
  const known = useDeviceVoices(language)
  const { say, saying } = useVoice()
  const hello = HELLO[language.id] ?? language.own
  return (
    <Panel
      title="Voice"
      hint="Recordings of real people come first. A voice of your device says the rest."
    >
      <div className="space-y-3">
        {known && known.voices.length > 0 ? (
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1 space-y-1.5">
              <Label htmlFor="language-voice">Voice on this device</Label>
              <NativeSelect
                id="language-voice"
                className="w-full"
                value={known.used?.voiceURI ?? ""}
                onChange={(event) =>
                  chooseVoice(language.id, event.target.value)
                }
              >
                {known.voices.map(({ voiceURI, name, lang }) => (
                  <NativeSelectOption key={voiceURI} value={voiceURI}>
                    {shortName(name)} ({lang})
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            <SayButton
              label="Try this voice"
              size="icon"
              active={saying === hello}
              onSay={() => void say({ text: hello })}
            />
          </div>
        ) : (
          known && (
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">
                This device has no voice for {language.name}.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void say({ text: hello })}
              >
                Try anyway
              </Button>
            </div>
          )
        )}
        <MuteNote language={language} />
      </div>
    </Panel>
  )
}

function RemovePanel({
  course,
  language,
  onRemoved,
}: {
  course: CourseSummary
  language: Language
  onRemoved: () => void
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const remove = useMutation({
    mutationFn: () => removeLanguage(language.id),
    onSuccess: () => {
      onRemoved()
      router.replace(LANGUAGES_PAGE)
    },
    onError: (error) => toast.error(error.message),
  })
  const confirm = (event: MouseEvent) => {
    event.preventDefault()
    remove.mutate()
  }
  return (
    <Panel
      title={`Stop learning ${language.name}`}
      hint="Takes the language away, with your words and how well you know them."
    >
      <AlertDialog
        open={open}
        onOpenChange={(next) => !remove.isPending && setOpen(next)}
      >
        <AlertDialogTrigger asChild>
          <Button variant="destructive" size="sm">
            <Trash2Icon />
            Remove {language.name}
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {language.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              {course.learned
                ? `The ${course.learned} word${course.learned === 1 ? "" : "s"} you learned and when they come back are deleted. This can't be undone.`
                : "You haven't learned any words yet, so nothing is lost."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={confirm}
              disabled={remove.isPending}
            >
              {remove.isPending && <Spinner />}
              Remove {language.name}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Panel>
  )
}

/** How the language is learned: from where, how fast, and how it sounds. */
export function SettingsTab({
  course,
  language,
  onChange,
  onRemoved,
}: {
  course: CourseSummary
  language: Language
  onChange: Change
  onRemoved: () => void
}) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Panel
        title="Pace and level"
        hint="Another level brings its own new words. What you learned stays."
      >
        <div className="space-y-5">
          <PerDayPicker
            value={course.perDay}
            onChange={(perDay) => onChange({ perDay })}
          />
          <LevelPicker
            language={language}
            value={course.level}
            onChange={(level) => onChange({ level })}
          />
        </div>
      </Panel>
      <div className="space-y-4">
        <Panel title="Cards">
          <div className="space-y-4">
            <Toggle
              id="autoplay"
              label="Say each word by itself"
              hint="You hear it as soon as it comes up."
              value={course.autoplay}
              onChange={(autoplay) => onChange({ autoplay })}
            />
            <Toggle
              id="slow"
              label="Speak slowly"
              hint="Words and sentences are said at a slower pace."
              value={course.slow}
              onChange={(slow) => onChange({ slow })}
            />
            <Toggle
              id="readings"
              label="Show how a word is read"
              hint="Turn it off to practise reading: it then only shows with the answer."
              value={course.readings}
              onChange={(readings) => onChange({ readings })}
            />
          </div>
        </Panel>
        <VoicePanel language={language} />
        <RemovePanel
          course={course}
          language={language}
          onRemoved={onRemoved}
        />
      </div>
    </div>
  )
}
