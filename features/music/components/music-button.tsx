"use client"

import { HeadphonesIcon, PauseIcon, SkipForwardIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { skip, toggleMusic, useMusic } from "./music-player"

/** Music within reach where the corner player is covered, as by a lesson's panel. */
export function MusicButton() {
  const music = useMusic()
  return (
    <span className="inline-flex items-center">
      <Button variant="ghost" size="sm" onClick={toggleMusic}>
        {music.playing ? <PauseIcon /> : <HeadphonesIcon />}
        {music.playing ? "Pause music" : "Music"}
      </Button>
      {music.index >= 0 && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Next track"
          onClick={() => skip(1)}
        >
          <SkipForwardIcon />
        </Button>
      )}
    </span>
  )
}
