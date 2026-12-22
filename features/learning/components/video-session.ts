/**
 * The one video player of the app. It lives outside the pages, so a video carries on while you move around: its frame
 * is moved between the video area of a page and the box in the corner, never shown in both.
 */
import { useSyncExternalStore } from "react"
import { resumeAt } from "../lib/video"
import { PLAYER_STATE, createWatching, type Loop } from "../lib/watching"
import type { LearningPlan, TopicVideo } from "../types"
import { sendWatch } from "./api"
import { loadYouTube, playerProblem, type YouTubePlayer } from "./youtube-api"

const LOOK_EVERY_MS = 250

export type VideoState = {
  /** What the player holds, as it was when opened. */
  open: {
    key: string
    planId: string
    video: TopicVideo
    startAt: number
  } | null
  /** Its frame is in a page's video area; otherwise it is in the corner box. */
  docked: boolean
  ready: boolean
  played: boolean
  playing: boolean
  problem: string
  speed: number
  loop: Loop
}

const CLOSED: VideoState = {
  open: null,
  docked: false,
  ready: false,
  played: false,
  playing: false,
  problem: "",
  speed: 1,
  loop: {},
}

let state = CLOSED
const listeners = new Set<() => void>()

function set(patch: Partial<VideoState>) {
  state = { ...state, ...patch }
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const useVideoState = () =>
  useSyncExternalStore(
    subscribe,
    () => state,
    () => CLOSED
  )

export const videoKey = (planId: string, video: TopicVideo) =>
  `${planId}:${video.topicId}:${video.videoId}:${video.round}`

type Saved = (
  planId: string,
  video: TopicVideo,
  plan: LearningPlan | null
) => void

/** What the player needs from the app around it, kept up to date by the corner box. */
const environment = { today: "", timing: false, saved: (() => {}) as Saved }

export function setVideoEnvironment(next: Partial<typeof environment>) {
  Object.assign(environment, next)
}

type Live = {
  host: HTMLDivElement
  watching: ReturnType<typeof createWatching>
  player: YouTubePlayer | null
  ready: boolean
  /** Goes up each time the player is made anew, so what an older one says is dropped. */
  made: number
  stop: () => void
}

let live: Live | null = null
/** The video area of the page on screen, while there is one, and the box in the corner. */
let page: HTMLElement | null = null
let corner: HTMLElement | null = null
/** An area the video was sent to the corner from: it is not given it back unasked. */
let sentAway: HTMLElement | null = null

function createPlayer(at: Live, startAt: number, autoplay: boolean) {
  const made = ++at.made
  const current = () => live === at && at.made === made
  const element = document.createElement("div")
  at.host.replaceChildren(element)
  const videoId = state.open!.video.videoId
  let began = false
  // A browser may refuse to start it by itself, and says nothing when it does.
  if (autoplay)
    window.setTimeout(() => {
      if (current() && !began) set({ playing: false })
    }, 8000)
  loadYouTube().then(
    (YT) => {
      if (!current()) return
      const player = new YT.Player(element, {
        videoId,
        host: "https://www.youtube-nocookie.com",
        width: "100%",
        height: "100%",
        playerVars: {
          start: startAt,
          autoplay: autoplay ? 1 : 0,
          rel: 0,
          playsinline: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: () => {
            if (!current()) return
            at.ready = true
            at.watching.use(player)
            if (state.speed !== 1) player.setPlaybackRate(state.speed)
            set({ ready: true })
          },
          onStateChange: ({ data }) => {
            if (!current()) return
            at.watching.changed(data)
            if (data === PLAYER_STATE.playing) {
              began = true
              set({ playing: true })
            } else if (
              data === PLAYER_STATE.paused ||
              data === PLAYER_STATE.ended
            )
              set({ playing: false })
          },
          onPlaybackRateChange: ({ data }) => {
            if (current()) set({ speed: data })
          },
          onError: ({ data }) => {
            if (current()) set({ problem: playerProblem(data), playing: false })
          },
        },
      })
      at.player = player
    },
    () => {
      if (current())
        set({
          problem:
            "The YouTube player could not load. An ad blocker may be stopping it.",
          playing: false,
        })
    }
  )
}

function destroyPlayer(at: Live) {
  at.watching.use(null)
  at.ready = false
  try {
    at.player?.destroy()
  } catch {
    // Not ready yet: taking the frame out below is enough.
  }
  at.player = null
  at.host.replaceChildren()
}

type Movable = HTMLElement & {
  moveBefore?: (node: Node, child: Node | null) => void
}

function moveTo(parent: Movable) {
  const at = live
  if (!at || at.host.parentElement === parent) return
  if (parent.moveBefore && parent.isConnected && at.host.isConnected) {
    parent.moveBefore(at.host, null)
    return
  }
  // Moving a frame any other way loads it again, so the player is made anew where the video was.
  const time =
    at.ready && at.player ? at.player.getCurrentTime() : state.open!.startAt
  at.watching.flush()
  destroyPlayer(at)
  parent.append(at.host)
  set({ ready: false })
  createPlayer(at, Math.floor(time), state.playing)
}

export function closeVideo() {
  const at = live
  if (!at) return
  at.stop()
  // Before the player goes, while it can still be asked where it is.
  at.watching.flush()
  destroyPlayer(at)
  at.host.remove()
  live = null
  set(CLOSED)
}

function open(planId: string, video: TopicVideo, autoplay: boolean) {
  closeVideo()
  const place = page ?? corner
  if (!place) return
  const host = document.createElement("div")
  host.className = "size-full [&>iframe]:size-full"
  place.append(host)
  const watching = createWatching({
    planId,
    video,
    send: (report) =>
      sendWatch(report).then((saved) => {
        if (saved) environment.saved(planId, saved.video, saved.plan)
      }),
    context: () => ({
      today: environment.today,
      timing: environment.timing,
      loop: state.loop,
    }),
    onStart: () => set({ played: true }),
  })
  const interval = window.setInterval(() => watching.tick(), LOOK_EVERY_MS)
  const hidden = () => {
    if (document.visibilityState === "hidden") watching.flush()
  }
  document.addEventListener("visibilitychange", hidden)
  live = {
    host,
    watching,
    player: null,
    ready: false,
    made: 0,
    stop: () => {
      window.clearInterval(interval)
      document.removeEventListener("visibilitychange", hidden)
    },
  }
  const startAt = resumeAt(video)
  set({
    ...CLOSED,
    open: { key: videoKey(planId, video), planId, video, startAt },
    docked: place === page,
  })
  createPlayer(live, startAt, autoplay)
}

/**
 * A page's video area wants `video`. Another video in the corner box stays there, unless this one was picked
 * (`takeOver`).
 */
export function showInPage(
  area: HTMLElement,
  planId: string,
  video: TopicVideo,
  takeOver: boolean
) {
  page = area
  if (area === sentAway) return
  if (state.open?.key === videoKey(planId, video)) {
    moveTo(area)
    set({ docked: true })
    return
  }
  const sameVideo =
    state.open?.planId === planId &&
    state.open.video.topicId === video.topicId &&
    state.open.video.videoId === video.videoId
  if (state.open && !state.docked && !takeOver && !sameVideo) return
  open(planId, video, false)
}

/** Asked for in so many words: the video comes into this area and plays. */
export function playInPage(
  area: HTMLElement,
  planId: string,
  video: TopicVideo
) {
  page = area
  sentAway = null
  if (state.open?.key === videoKey(planId, video)) {
    moveTo(area)
    set({ docked: true })
  } else open(planId, video, true)
}

/** The page's video area is going away. What is playing carries on in the corner; what is not is closed. */
export function leavePage(area: HTMLElement) {
  if (sentAway === area) sentAway = null
  if (page !== area) return
  page = null
  if (!state.docked) return
  if (state.playing && corner) {
    moveTo(corner)
    set({ docked: false })
  } else closeVideo()
}

/** Sends the video to the corner, playing or not. */
export function minimiseVideo() {
  if (!state.docked || !corner) return
  sentAway = page
  moveTo(corner)
  set({ docked: false })
}

export function setVideoCorner(node: HTMLElement | null) {
  corner = node
  // The box goes away when the app's pages do, as on signing out: nothing may carry on playing. React also takes
  // it off and puts it straight back in development, so this waits to see whether it stays gone.
  if (!node)
    queueMicrotask(() => {
      if (!corner) closeVideo()
    })
}

/** Closes the player when what it holds has been removed. */
export function dropVideo(planId: string, topicId?: string, videoId?: string) {
  const held = state.open
  if (
    held?.planId === planId &&
    (!topicId || held.video.topicId === topicId) &&
    (!videoId || held.video.videoId === videoId)
  )
    closeVideo()
}

export const setVideoLoop = (loop: Loop) => set({ loop })

export function setVideoSpeed(rate: number) {
  if (live?.ready) live.player?.setPlaybackRate(rate)
}

export function seekVideo(seconds: number) {
  if (live?.ready) live.player?.seekTo(seconds, true)
}

export const videoTime = () =>
  live?.ready && live.player ? live.player.getCurrentTime() : 0
