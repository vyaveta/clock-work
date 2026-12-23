/**
 * The app's one music player. It plays through a single audio element that belongs to no page, so the music carries
 * on while you move around. One sound at a time: it waits while a video plays.
 */
import { useSyncExternalStore } from "react"
import { playOrder, stepIn } from "../lib/playlist"
import { STATIONS } from "../lib/stations"
import type { Track } from "../lib/track"

export type MusicState = {
  queue: Track[]
  /** Which of them is chosen; -1 before anything is, and after the music is closed. */
  index: number
  /** The station the queue came from, or "search". */
  source: string
  playing: boolean
  loading: boolean
  shuffle: boolean
  /** From 0 to 1. */
  volume: number
  time: number
  length: number
  problem: string
}

const SAVED = "music-player"
/** This many tracks that will not load, one after another, and it stops trying. */
const GIVE_UP_AFTER = 3

const SILENT: MusicState = {
  queue: STATIONS[0].tracks,
  index: -1,
  source: STATIONS[0].id,
  playing: false,
  loading: false,
  shuffle: false,
  volume: 0.6,
  time: 0,
  length: 0,
  problem: "",
}

let state = SILENT
let restored = false
const listeners = new Set<() => void>()

/** What was chosen last time: the station, shuffle and how loud. Nothing starts by itself. */
function restore() {
  restored = true
  try {
    const saved = JSON.parse(localStorage.getItem(SAVED) ?? "{}")
    const station = STATIONS.find((item) => item.id === saved.source)
    state = {
      ...state,
      shuffle: saved.shuffle === true,
      volume:
        typeof saved.volume === "number" && saved.volume >= 0
          ? Math.min(saved.volume, 1)
          : state.volume,
      source: station?.id ?? state.source,
      queue: station?.tracks ?? state.queue,
    }
  } catch {
    // Not ours, or storage is off: the defaults do.
  }
}

function current() {
  if (!restored && typeof window !== "undefined") restore()
  return state
}

function remember() {
  const { source, shuffle, volume } = state
  localStorage.setItem(SAVED, JSON.stringify({ source, shuffle, volume }))
}

function set(patch: Partial<MusicState>) {
  state = { ...current(), ...patch }
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const useMusic = () =>
  useSyncExternalStore(subscribe, current, () => SILENT)

/** For code outside React. */
export const musicNow = current

let audio: HTMLAudioElement | null = null
/** Turned down for a moment, while Pika listens or speaks. The volume someone chose stays as it is. */
let hushed = false
const loudness = () => state.volume * (hushed ? 0.12 : 1)
let order: number[] = []
let failures = 0
let pausedForVideo = false

function element() {
  if (audio) return audio
  const made = new Audio()
  made.preload = "none"
  made.addEventListener("playing", () => {
    failures = 0
    set({ playing: true, loading: false, problem: "" })
  })
  made.addEventListener("pause", () => set({ playing: false, loading: false }))
  made.addEventListener("waiting", () => set({ loading: true }))
  made.addEventListener("timeupdate", () => set({ time: made.currentTime }))
  made.addEventListener("durationchange", () => {
    if (Number.isFinite(made.duration)) set({ length: made.duration })
  })
  made.addEventListener("ended", () => skip(1))
  made.addEventListener("error", () => {
    // Also fired when the music is closed and its address taken away.
    if (!made.getAttribute("src")) return
    failures++
    if (failures >= GIVE_UP_AFTER || state.queue.length < 2)
      set({
        playing: false,
        loading: false,
        problem:
          "The music could not be loaded. Check your connection and try again.",
      })
    else skip(1)
  })
  audio = made
  return made
}

function play() {
  element()
    .play()
    .catch((error: { name?: string }) => {
      // Another track was asked for before this one could start: not a failure.
      if (error?.name !== "AbortError") set({ playing: false, loading: false })
    })
}

function announce(track: Track) {
  if (!("mediaSession" in navigator)) return
  navigator.mediaSession.metadata = new MediaMetadata({
    title: track.title,
    artist: track.artist,
    album: "Focus music",
  })
  navigator.mediaSession.setActionHandler("previoustrack", () => skip(-1))
  navigator.mediaSession.setActionHandler("nexttrack", () => skip(1))
}

function load(index: number) {
  const track = state.queue[index]
  if (!track) return
  const player = element()
  player.src = track.url
  player.volume = loudness()
  set({ index, time: 0, length: track.seconds, loading: true, problem: "" })
  announce(track)
  play()
}

/** Plays `queue` from the track at `index`. */
export function playTrack(queue: Track[], index: number, source: string) {
  pausedForVideo = false
  failures = 0
  current()
  order = playOrder(queue.length, index, state.shuffle)
  set({ queue, source })
  remember()
  load(index)
}

export function toggleMusic() {
  pausedForVideo = false
  const { index, queue, source, shuffle } = current()
  if (index < 0) {
    const first = shuffle ? Math.floor(Math.random() * queue.length) : 0
    return playTrack(queue, first, source)
  }
  const player = element()
  if (!player.paused) return player.pause()
  // After a failure the address has to be asked for again.
  if (player.error) return load(index)
  play()
}

export function skip(delta: number) {
  if (state.index >= 0) load(stepIn(order, state.index, delta))
}

export function seekMusic(seconds: number) {
  if (audio && state.index >= 0) audio.currentTime = seconds
}

export function setMusicVolume(volume: number) {
  current()
  set({ volume })
  if (audio) audio.volume = loudness()
  remember()
}

export function hushMusic(on: boolean) {
  hushed = on
  if (audio) audio.volume = loudness()
}

export function toggleShuffle() {
  const shuffle = !current().shuffle
  order = playOrder(state.queue.length, Math.max(state.index, 0), shuffle)
  set({ shuffle })
  remember()
}

/** Closes the music: nothing is chosen and nothing is loading. */
export function stopMusic() {
  pausedForVideo = false
  if (!audio) return
  audio.pause()
  audio.removeAttribute("src")
  audio.load()
  if ("mediaSession" in navigator) navigator.mediaSession.metadata = null
  set({ index: -1, playing: false, loading: false, time: 0, problem: "" })
}

export function pauseForVideo() {
  if (!audio || audio.paused) return
  pausedForVideo = true
  audio.pause()
}

export function resumeAfterVideo() {
  if (!pausedForVideo) return
  pausedForVideo = false
  play()
}
