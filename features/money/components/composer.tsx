"use client"

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react"
import Link from "next/link"
import {
  ArrowUpIcon,
  ChevronLeftIcon,
  ImagePlusIcon,
  MicIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { ServiceError } from "@/features/pika/lib/chain"
import { cn } from "@/lib/utils"
import type { Upload } from "../client/api"
import { hearersOf } from "../client/hear"
import { pictureIn, previewOf, shrink } from "../client/image"
import { Recording } from "../client/recorder"
import type { Said } from "../hooks/use-chat"
import { useMoney } from "../hooks/use-money"
import { clockOf } from "../lib/wave"
import { LIMITS } from "../options"
import { NEW_AI } from "./get-ready"

/** A press that is shorter than this starts a recording that goes on by itself. */
const TAP_MS = 350
/** Sliding this far to the left throws the recording away. */
const CANCEL_PX = 90
/** Shorter than this, nothing was said. */
const LEAST_SECONDS = 0.6
/** Bars that are seen while someone talks. */
const BARS = 32

type Phase =
  | "idle"
  /** The browser is asking for the microphone. */
  | "starting"
  /** While the button is held. */
  | "held"
  /** It goes on without a finger on the button. */
  | "locked"

/** Where a message is written, spoken, or a screenshot added. */
export function Composer({
  isBusy,
  canAnswer,
  onSend,
}: {
  /** The last one is still on its way. */
  isBusy: boolean
  canAnswer: boolean
  onSend: (said: Said) => void
}) {
  const { setup } = useMoney()
  const [text, setText] = useState("")
  const [image, setImage] = useState<Upload | null>(null)
  const [opening, setOpening] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)

  /* The voice message */
  const [phase, setPhaseShown] = useState<Phase>("idle")
  const [seconds, setSeconds] = useState(0)
  const [levels, setLevels] = useState<number[]>([])
  const [slid, setSlid] = useState(0)
  const now = useRef<Phase>("idle")
  const recording = useRef<Recording | null>(null)
  const press = useRef({ at: 0, x: 0, isDown: false })
  /** Counted, so that a microphone that opens too late is closed again. */
  const round = useRef(0)
  const setPhase = useCallback((next: Phase) => {
    now.current = next
    setPhaseShown(next)
  }, [])

  const reset = useCallback(() => {
    round.current++
    recording.current = null
    setPhase("idle")
    setSlid(0)
    setSeconds(0)
    setLevels([])
  }, [setPhase])

  const cancel = useCallback(() => {
    recording.current?.cancel()
    reset()
  }, [reset])

  const finish = useCallback(async () => {
    const done = recording.current
    if (!done) return
    reset()
    if (done.seconds < LEAST_SECONDS) {
      done.cancel()
      toast("Hold the microphone while you talk, and let go to send.")
      return
    }
    const recorded = await done.finish()
    onSend({ text: "", image, recorded })
    setImage(null)
  }, [image, onSend, reset])
  /** The latest, for the recording that ends by itself. */
  const ending = useRef(finish)
  useEffect(() => {
    ending.current = finish
  }, [finish])

  const start = async () => {
    if (now.current !== "idle") return
    if (isBusy) return
    if (!hearersOf(setup.now()).length) {
      toast("A voice message needs someone to listen", {
        description:
          "Groq and Gemini can turn it into words, for free. Connect one of them first.",
        action: (
          <Button asChild size="xs">
            <Link href={NEW_AI}>Connect</Link>
          </Button>
        ),
      })
      return
    }
    const mine = ++round.current
    setPhase("starting")
    try {
      let shown = 0
      const made = await Recording.start((level) => {
        if (mine !== round.current) return
        const { current } = recording
        if (!current) return
        setLevels((before) => [...before.slice(1 - BARS), level])
        if (Math.floor(current.seconds) !== shown) {
          shown = Math.floor(current.seconds)
          setSeconds(shown)
        }
        if (current.isFull) void ending.current()
      })
      if (mine !== round.current) return made.cancel()
      recording.current = made
      navigator.vibrate?.(15)
      // The browser's question took the finger off the button, so it goes on without it.
      setPhase(press.current.isDown ? "held" : "locked")
    } catch (error) {
      if (mine !== round.current) return
      reset()
      toast.error("The microphone can't be used", {
        description:
          error instanceof ServiceError
            ? error.failure.message
            : (error as Error).message,
      })
    }
  }

  const down = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    press.current = { at: Date.now(), x: event.clientX, isDown: true }
    void start()
  }
  const move = (event: PointerEvent) => {
    if (now.current !== "held" || !press.current.isDown) return
    setSlid(Math.max(0, press.current.x - event.clientX))
  }
  const up = (event: PointerEvent) => {
    const { at, x, isDown } = press.current
    press.current.isDown = false
    if (!isDown || now.current !== "held") return
    if (x - event.clientX > CANCEL_PX) return cancel()
    if (Date.now() - at < TAP_MS) return setPhase("locked")
    void finish()
  }
  /** The system took the touch away, like for a call. Nothing is lost: it waits for them to say what to do. */
  const lost = () => {
    press.current.isDown = false
    if (now.current === "held") setPhase("locked")
  }

  // The microphone must not stay on when they leave the page.
  useEffect(
    () => () => {
      // A number, and not a part of the page.
      round.current++
      recording.current?.cancel()
    },
    []
  )
  const isOn = phase !== "idle"
  useEffect(() => {
    if (!isOn) return
    const pressed = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") cancel()
    }
    window.addEventListener("keydown", pressed)
    return () => window.removeEventListener("keydown", pressed)
  }, [isOn, cancel])

  const attach = async (file: File | null) => {
    if (!file) return
    setOpening(true)
    try {
      setImage(await shrink(file))
      field.current?.focus()
    } catch (error) {
      toast.error((error as Error).message)
    } finally {
      setOpening(false)
    }
  }

  const isReady = Boolean(text.trim() || image) && !opening
  const send = () => {
    if (!isReady || isBusy || !canAnswer) return
    onSend({ text: text.trim(), image, recorded: null })
    setText("")
    setImage(null)
  }
  const typed = (event: KeyboardEvent) => {
    if (
      event.key !== "Enter" ||
      event.shiftKey ||
      event.nativeEvent.isComposing
    )
      return
    event.preventDefault()
    send()
  }
  const isCancelling = slid > CANCEL_PX

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        send()
      }}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault()
        void attach(pictureIn(event.dataTransfer.files))
      }}
      className="rounded-2xl border bg-popover p-2 shadow-lg shadow-black/5 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50"
    >
      {(image || opening) && (
        <div className="flex items-center gap-3 px-1 pt-1 pb-2">
          {image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewOf(image)}
              alt="The screenshot you are about to send"
              className="h-16 w-12 rounded-lg border object-cover object-top"
            />
          ) : (
            <Spinner />
          )}
          <p className="min-w-0 flex-1 text-xs text-muted-foreground">
            Say who it is for, or just send it.
          </p>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Take the screenshot out"
            onClick={() => setImage(null)}
          >
            <XIcon />
          </Button>
        </div>
      )}
      <div className="flex items-end gap-1.5">
        {isOn ? (
          <div
            role="status"
            className="flex h-10 min-w-0 flex-1 items-center gap-2.5 overflow-hidden px-1"
          >
            {phase === "locked" && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Throw the voice message away"
                onClick={cancel}
              >
                <Trash2Icon className="text-destructive" />
              </Button>
            )}
            {phase === "starting" ? (
              <span className="truncate text-sm text-muted-foreground">
                Turning on the microphone. Allow it if your browser asks.
              </span>
            ) : (
              <>
                <span
                  aria-hidden
                  className="size-2.5 shrink-0 rounded-full bg-destructive motion-safe:animate-pulse"
                />
                <span className="shrink-0 text-sm tabular-nums">
                  <span className="sr-only">Recording </span>
                  {clockOf(seconds)}
                </span>
                <span
                  aria-hidden
                  className="flex h-7 min-w-0 flex-1 items-center justify-end gap-0.5 overflow-hidden text-primary"
                >
                  {levels.map((level, at) => (
                    <span
                      key={at}
                      className="w-1 shrink-0 rounded-full bg-current"
                      style={{
                        height: `${Math.min(100, 12 + Math.sqrt(level) * 220)}%`,
                      }}
                    />
                  ))}
                </span>
                {phase === "held" && (
                  <span
                    className={cn(
                      "relative flex shrink-0 items-center self-stretch bg-popover px-1 text-xs",
                      isCancelling
                        ? "font-medium text-destructive"
                        : "text-muted-foreground"
                    )}
                    style={{
                      transform: `translateX(${-Math.min(slid, CANCEL_PX) / 3}px)`,
                    }}
                  >
                    <ChevronLeftIcon aria-hidden className="size-4" />
                    {isCancelling ? "Let go to cancel" : "Slide to cancel"}
                  </span>
                )}
              </>
            )}
          </div>
        ) : (
          <>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-10"
              disabled={opening}
              aria-label="Add a screenshot"
              title="Add a screenshot"
              onClick={() => picker.current?.click()}
            >
              <ImagePlusIcon />
            </Button>
            <textarea
              ref={field}
              value={text}
              rows={1}
              maxLength={LIMITS.message}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={typed}
              onPaste={(event) => {
                const file = pictureIn(event.clipboardData.files)
                if (!file) return
                event.preventDefault()
                void attach(file)
              }}
              aria-label="Message to Pika"
              placeholder="Message Pika"
              className="field-sizing-content max-h-40 min-h-10 min-w-0 flex-1 resize-none bg-transparent py-2 text-base leading-6 outline-none placeholder:text-muted-foreground sm:text-sm"
            />
          </>
        )}
        <input
          ref={picker}
          type="file"
          accept="image/*"
          hidden
          onChange={(event) => {
            void attach(pictureIn(event.target.files))
            event.target.value = ""
          }}
        />
        {phase === "locked" ? (
          <Button
            type="button"
            size="icon"
            className="size-10 rounded-full"
            aria-label="Send the voice message"
            onClick={() => void finish()}
          >
            <ArrowUpIcon />
          </Button>
        ) : (
          <>
            {isReady && !isOn && (
              <Button
                type="submit"
                size="icon"
                className="size-10 rounded-full"
                disabled={isBusy || !canAnswer}
                aria-label="Send"
              >
                <ArrowUpIcon />
              </Button>
            )}
            {!text.trim() && (
              <Button
                type="button"
                size="icon"
                variant={image && !isOn ? "outline" : "default"}
                disabled={isBusy || !canAnswer}
                aria-label="Record a voice message. Hold it and let go to send, or press it to talk hands-free"
                title="Hold to record, let go to send"
                onPointerDown={down}
                onPointerMove={move}
                onPointerUp={up}
                onPointerCancel={lost}
                onContextMenu={(event) => event.preventDefault()}
                // A keyboard and a screen reader press it without a pointer.
                onClick={(event) => {
                  if (event.detail === 0) void start()
                }}
                className={cn(
                  "size-10 touch-none rounded-full select-none",
                  phase === "held" && "scale-125",
                  isCancelling && "bg-destructive"
                )}
              >
                <MicIcon />
              </Button>
            )}
          </>
        )}
      </div>
    </form>
  )
}
