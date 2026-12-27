"use client"

import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from "react"
import { cn } from "@/lib/utils"
import type { LiveConnection, LiveState } from "../client/connection"
import {
  createClickCounter,
  modifiersOf,
  readKey,
  wheelPixels,
} from "../client/input"
import { PikaPointer } from "./pika-pointer"

const BUTTONS = ["left", "middle", "right"] as const
const within = (value: number) => Math.max(-100, Math.min(5_000, value))

/**
 * The picture of the live browser, and everything the person does on it. A text field that can't be seen takes the
 * keys, so pasting, accents and input methods such as Pinyin work as in any other field.
 */
export function LiveScreen({
  connection,
  state,
  ready,
  onLeave,
}: {
  connection: LiveConnection
  state: LiveState
  /** To be typed on right away. */
  ready: boolean
  /** Shift+Escape: to the address bar, as Tab belongs to the site. */
  onLeave: () => void
}) {
  const area = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const [focused, setFocused] = useState(false)
  const { size } = state

  // The pictures.
  useEffect(() => {
    const target = canvas.current
    const pen = target?.getContext("2d", { alpha: false })
    if (!target || !pen) return
    return connection.show(async (picture) => {
      const bitmap = await createImageBitmap(picture)
      if (target.width !== bitmap.width || target.height !== bitmap.height) {
        target.width = bitmap.width
        target.height = bitmap.height
      }
      pen.drawImage(bitmap, 0, 0)
      bitmap.close()
    })
  }, [connection])

  // The site gets the room there is. After a moment, as a window that is dragged larger changes all the time.
  useEffect(() => {
    const box = area.current
    if (!box) return
    let timer: ReturnType<typeof setTimeout>
    const observer = new ResizeObserver(() => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        const { width, height } = box.getBoundingClientRect()
        if (width >= 1 && height >= 1)
          connection.send({ t: "size", width, height })
      }, 200)
    })
    observer.observe(box)
    return () => {
      clearTimeout(timer)
      observer.disconnect()
    }
  }, [connection])

  // Nothing is sent while nobody can see it.
  useEffect(() => {
    const tell = () => connection.send({ t: "watching", on: !document.hidden })
    document.addEventListener("visibilitychange", tell)
    return () => document.removeEventListener("visibilitychange", tell)
  }, [connection])

  useWheel(canvas, connection, size)
  const ripple = useRef<HTMLDivElement>(null)
  const pointers = usePointers(
    connection,
    size,
    () => field.current?.focus({ preventScroll: true }),
    (x, y) => showClick(ripple.current, x, y)
  )
  const keys = useKeys(connection, onLeave)

  return (
    <div
      ref={area}
      className={cn(
        "relative size-full overflow-hidden bg-white",
        focused && "ring-2 ring-ring/50 ring-inset"
      )}
    >
      <canvas
        ref={canvas}
        {...pointers}
        aria-hidden
        className="block size-full touch-none select-none"
        style={{ cursor: state.pointer }}
      />
      <textarea
        ref={field}
        {...keys}
        aria-label="The website. What you type goes to it. Press Shift and Escape for the address bar."
        autoCapitalize="off"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        autoFocus={ready}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          keys.onBlur()
          setFocused(false)
        }}
        className="pointer-events-none absolute bottom-2 left-2 h-6 w-40 resize-none opacity-0"
      />
      <div
        ref={ripple}
        aria-hidden
        className="pointer-events-none absolute -mt-4 -ml-4 size-8 rounded-full border-2 border-primary bg-primary/25 opacity-0"
      />
      {state.aim && <PikaPointer aim={state.aim} size={size} />}
      {state.choices && (
        <Choices
          key={`${state.choices.x},${state.choices.y}`}
          choices={state.choices}
          size={size}
          onChoose={(index) => {
            connection.choose(index)
            field.current?.focus({ preventScroll: true })
          }}
        />
      )}
    </div>
  )
}

type Size = LiveState["size"]

/** Shows at once that a click was heard. What the site does with it comes a moment later, with the next pictures. */
function showClick(ripple: HTMLDivElement | null, x: number, y: number) {
  const box = ripple?.parentElement?.getBoundingClientRect()
  if (!ripple || !box) return
  ripple.style.left = `${x - box.left}px`
  ripple.style.top = `${y - box.top}px`
  const calm =
    document.documentElement.dataset.motion === "reduce" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  for (const last of ripple.getAnimations()) last.cancel()
  ripple.animate(
    calm
      ? { opacity: [0.8, 0] }
      : { opacity: [0.9, 0], transform: ["scale(0.4)", "scale(1.2)"] },
    { duration: 350, easing: "ease-out" }
  )
}

/** Where on the site a point of the picture is. */
function pointOn(
  target: Element,
  { clientX, clientY }: { clientX: number; clientY: number },
  size: Size
) {
  const box = target.getBoundingClientRect()
  return {
    x: within(((clientX - box.left) / box.width) * size.width),
    y: within(((clientY - box.top) / box.height) * size.height),
  }
}

/** Not through React, which doesn't let a wheel be kept from scrolling the page around it. */
function useWheel(
  canvas: RefObject<HTMLCanvasElement | null>,
  connection: LiveConnection,
  size: Size
) {
  useEffect(() => {
    const target = canvas.current
    if (!target) return
    const turn = (event: WheelEvent) => {
      // With Ctrl it makes everything larger, as anywhere.
      if (event.ctrlKey) return
      event.preventDefault()
      connection.send({
        t: "wheel",
        ...pointOn(target, event, size),
        ...wheelPixels(event, size.height),
        modifiers: modifiersOf(event),
      })
    }
    target.addEventListener("wheel", turn, { passive: false })
    return () => target.removeEventListener("wheel", turn)
  }, [canvas, connection, size])
}

function usePointers(
  connection: LiveConnection,
  size: Size,
  focus: () => void,
  /** The left button went down here, or a finger tapped. */
  pressed: (x: number, y: number) => void
) {
  const [countClicks] = useState(createClickCounter)
  /** How many clicks the button that is down makes. */
  const clicks = useRef(0)
  /** A finger on the screen: it scrolls, or taps when it doesn't move. */
  const finger = useRef<{ x: number; y: number; moved: boolean } | null>(null)

  const send = (
    event: PointerEvent<HTMLCanvasElement>,
    what: "move" | "down" | "up",
    count = 0
  ) =>
    connection.send({
      t: "mouse",
      what,
      ...pointOn(event.currentTarget, event, size),
      button: what === "move" ? "none" : (BUTTONS[event.button] ?? "none"),
      held: event.buttons & 31,
      clicks: count,
      modifiers: modifiersOf(event),
    })

  return {
    onContextMenu: (event: { preventDefault: () => void }) =>
      event.preventDefault(),
    onPointerDown(event: PointerEvent<HTMLCanvasElement>) {
      // Keeps the focus where it is put here, and a middle click from starting to scroll.
      event.preventDefault()
      focus()
      if (event.pointerType === "touch") {
        finger.current = { x: event.clientX, y: event.clientY, moved: false }
        return
      }
      if (!BUTTONS[event.button]) return
      // Goes on when the mouse leaves the picture, to select text for example.
      event.currentTarget.setPointerCapture(event.pointerId)
      clicks.current = countClicks(
        event.timeStamp,
        event.clientX,
        event.clientY,
        event.button
      )
      if (event.button === 0) pressed(event.clientX, event.clientY)
      send(event, "down", clicks.current)
    },
    onPointerMove(event: PointerEvent<HTMLCanvasElement>) {
      const start = finger.current
      if (event.pointerType !== "touch") return send(event, "move")
      if (!start) return
      const dx = start.x - event.clientX
      const dy = start.y - event.clientY
      if (!start.moved && Math.hypot(dx, dy) < 8) return
      finger.current = { x: event.clientX, y: event.clientY, moved: true }
      connection.send({
        t: "wheel",
        ...pointOn(event.currentTarget, event, size),
        dx,
        dy,
        modifiers: 0,
      })
    },
    onPointerUp(event: PointerEvent<HTMLCanvasElement>) {
      if (event.pointerType === "touch") {
        const tapped = finger.current && !finger.current.moved
        finger.current = null
        if (!tapped) return
        pressed(event.clientX, event.clientY)
        send(event, "move")
        send(event, "down", 1)
        return send(event, "up", 1)
      }
      if (BUTTONS[event.button]) send(event, "up", clicks.current)
    },
    onPointerCancel() {
      finger.current = null
    },
  }
}

function useKeys(connection: LiveConnection, onLeave: () => void) {
  /** Keys that are down, to let go of when the person goes elsewhere. */
  const held = useRef(new Map<string, { key: string; number: number }>())

  const release = (code: string, modifiers: number) => {
    const down = held.current.get(code)
    if (!down) return
    held.current.delete(code)
    connection.send({
      t: "key",
      what: "up",
      ...down,
      code,
      repeat: false,
      modifiers,
    })
  }
  /** Text that was not typed key by key: pasted, or made by an input method. */
  const write = (text: string) => {
    if (text) connection.send({ t: "text", text: text.slice(0, 50_000) })
  }

  return {
    onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
      if (event.nativeEvent.isComposing) return
      const read = readKey(event)
      if (!read) return
      event.preventDefault()
      if (read === "leave") return onLeave()
      connection.send(read)
      if (read.t === "key")
        held.current.set(read.code, { key: read.key, number: read.number })
    },
    onKeyUp(event: KeyboardEvent<HTMLTextAreaElement>) {
      release(event.code.slice(0, 30), modifiersOf(event))
    },
    onBlur() {
      for (const code of [...held.current.keys()]) release(code, 0)
    },
    onPaste(event: ClipboardEvent<HTMLTextAreaElement>) {
      event.preventDefault()
      write(event.clipboardData.getData("text/plain"))
    },
    onInput(event: { currentTarget: HTMLTextAreaElement; nativeEvent: Event }) {
      if ((event.nativeEvent as InputEvent).isComposing) return
      write(event.currentTarget.value)
      event.currentTarget.value = ""
    },
    onCompositionEnd(event: { currentTarget: HTMLTextAreaElement }) {
      write(event.currentTarget.value)
      event.currentTarget.value = ""
    },
  }
}

/** A site's drop-down list. Chromium shows those in a window of its own, which is not in the picture. */
function Choices({
  choices: { x, y, width, options, selected },
  size,
  onChoose,
}: {
  choices: NonNullable<LiveState["choices"]>
  size: Size
  onChoose: (index: number | null) => void
}) {
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const items = list.current?.querySelectorAll<HTMLButtonElement>(
      "button:not(:disabled)"
    )
    const current = list.current?.querySelector<HTMLButtonElement>(
      "[aria-selected=true]:not(:disabled)"
    )
    ;(current ?? items?.[0])?.focus()
  }, [])

  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const items = [
      ...event.currentTarget.querySelectorAll<HTMLButtonElement>(
        "button:not(:disabled)"
      ),
    ]
    const at = items.indexOf(document.activeElement as HTMLButtonElement)
    const next = {
      ArrowDown: at + 1,
      ArrowUp: at - 1,
      Home: 0,
      End: items.length - 1,
    }[event.key]
    if (next !== undefined) {
      event.preventDefault()
      items[Math.max(0, Math.min(items.length - 1, next))]?.focus()
    } else if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault()
      onChoose(null)
    }
  }

  // Below the field, or above the bottom edge when there is little room.
  const top = Math.max(8, Math.min(y, size.height - 200))
  return (
    <>
      <div
        aria-hidden
        className="absolute inset-0"
        onPointerDown={() => onChoose(null)}
      />
      <div
        ref={list}
        role="listbox"
        aria-label="Choose one"
        onKeyDown={move}
        className="absolute overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
        style={{
          left: `${(Math.max(0, Math.min(x, size.width - 160)) / size.width) * 100}%`,
          top: `${(top / size.height) * 100}%`,
          minWidth: `max(10rem, ${(width / size.width) * 100}%)`,
          maxWidth: "90%",
          maxHeight: `${Math.min(60, ((size.height - top - 8) / size.height) * 100)}%`,
        }}
      >
        {options.map(({ label, disabled }, index) => (
          <button
            key={index}
            type="button"
            role="option"
            aria-selected={index === selected}
            disabled={disabled}
            onClick={() => onChoose(index)}
            className="block w-full truncate rounded-sm px-2 py-1 text-left text-sm outline-none hover:bg-accent focus:bg-accent focus:text-accent-foreground disabled:opacity-50 aria-selected:font-medium"
          >
            {label || "\u00a0"}
          </button>
        ))}
      </div>
    </>
  )
}
