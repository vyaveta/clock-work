"use client"

import { useEffect, useSyncExternalStore } from "react"
import { MiniVideo } from "@/features/learning/components/mini-video"
import { useVideoState } from "@/features/learning/components/video-session"
import { MusicDock } from "@/features/music/components/music-dock"
import {
  pauseForVideo,
  resumeAfterVideo,
  stopMusic,
} from "@/features/music/components/music-player"

const never = () => () => {}

/**
 * What carries on across the app's pages: the video in the corner and the music. It sits in the dashboard layout,
 * which stays while the pages inside it change.
 */
export function MediaDock() {
  const inBrowser = useSyncExternalStore(
    never,
    () => true,
    () => false
  )
  return inBrowser ? <Dock /> : null
}

function Dock() {
  const { playing } = useVideoState()

  // One at a time: the music waits while a video plays, and comes back after it.
  useEffect(() => {
    if (playing) {
      pauseForVideo()
      return
    }
    const later = window.setTimeout(resumeAfterVideo, 600)
    return () => window.clearTimeout(later)
  }, [playing])

  // Signing out takes this away: nothing may play on.
  useEffect(() => () => stopMusic(), [])

  return (
    <>
      <MiniVideo />
      <MusicDock />
    </>
  )
}
