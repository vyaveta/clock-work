"use client"

import { useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import {
  PauseIcon,
  PlayIcon,
  SearchIcon,
  ShuffleIcon,
  SkipBackIcon,
  SkipForwardIcon,
  Volume2Icon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { timecode } from "@/features/learning/lib/video"
import { cn } from "@/lib/utils"
import { searchCommons } from "../lib/commons"
import { STATIONS } from "../lib/stations"
import {
  playTrack,
  seekMusic,
  setMusicVolume,
  skip,
  toggleMusic,
  toggleShuffle,
  type MusicState,
} from "./music-player"

const SEARCH = "search"

/** Stations, search, what is playing and its controls. */
export function MusicPanel({ music }: { music: MusicState }) {
  const [tab, setTab] = useState(music.source)
  const [text, setText] = useState("")
  const [query, setQuery] = useState("")
  const results = useQuery({
    queryKey: ["commons-music", query],
    queryFn: ({ signal }) => searchCommons(query, signal),
    enabled: query.length >= 2,
    staleTime: 60 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
  })

  const station = STATIONS.find((item) => item.id === tab)
  const listed = station?.tracks ?? results.data ?? []
  const track = music.index >= 0 ? music.queue[music.index] : undefined

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setQuery(text.trim())
  }

  return (
    <div className="space-y-2.5 p-3">
      <div role="group" aria-label="Stations" className="flex flex-wrap gap-1">
        {[...STATIONS, { id: SEARCH, label: "Search" }].map((item) => (
          <Button
            key={item.id}
            size="xs"
            variant={tab === item.id ? "default" : "outline"}
            aria-pressed={tab === item.id}
            onClick={() => setTab(item.id)}
          >
            {item.id === SEARCH && <SearchIcon />}
            {item.label}
          </Button>
        ))}
      </div>

      {station ? (
        <p className="text-xs text-muted-foreground">{station.about}</p>
      ) : (
        <form onSubmit={submit} className="flex gap-1.5">
          <Input
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="piano, jazz, ocean…"
            aria-label="Search for music"
            maxLength={80}
          />
          <Button type="submit" size="sm" disabled={text.trim().length < 2}>
            Search
          </Button>
        </form>
      )}

      {!station && results.isFetching && <Skeleton className="h-20 w-full" />}
      {!station && results.error && (
        <p className="text-xs text-destructive">{results.error.message}</p>
      )}
      {!station && results.data?.length === 0 && (
        <p className="text-xs text-muted-foreground">
          Nothing found. Try other words.
        </p>
      )}

      {listed.length > 0 && (
        <ul className="max-h-40 overflow-y-auto">
          {listed.map((item, index) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => playTrack(listed, index, tab)}
                aria-current={item.id === track?.id}
                className={cn(
                  "flex w-full items-center gap-2 rounded-md px-2 py-1 text-left hover:bg-muted",
                  item.id === track?.id && "bg-primary/10"
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-medium">
                    {item.title}
                  </span>
                  <span className="block truncate text-[11px] text-muted-foreground">
                    {item.artist}
                  </span>
                </span>
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  {timecode(item.seconds)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="space-y-1.5 border-t pt-2">
        {track ? (
          <div>
            <p className="truncate text-sm font-medium" title={track.title}>
              {track.title}
            </p>
            {/* What the licence asks for: who made it, under which licence, and where it is from. */}
            <p className="text-[11px] text-muted-foreground">
              {track.artist} ·{" "}
              {track.licenseUrl ? (
                <a
                  href={track.licenseUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="underline underline-offset-2"
                >
                  {track.license}
                </a>
              ) : (
                track.license
              )}{" "}
              ·{" "}
              <a
                href={track.page}
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-2"
              >
                Wikimedia Commons
              </a>
            </p>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            Pick a track, or press play.
          </p>
        )}

        <div className="flex items-center gap-2 text-[11px] text-muted-foreground tabular-nums">
          <span>{timecode(music.time)}</span>
          <input
            type="range"
            min={0}
            max={Math.max(1, Math.round(music.length))}
            value={Math.round(music.time)}
            disabled={!track}
            onChange={(event) => seekMusic(Number(event.target.value))}
            aria-label="Place in the track"
            className="h-1.5 min-w-0 flex-1 accent-primary"
          />
          <span>{timecode(music.length)}</span>
        </div>

        <div className="flex items-center gap-1">
          <Button
            size="icon-sm"
            variant={music.shuffle ? "secondary" : "ghost"}
            aria-label="Shuffle"
            aria-pressed={music.shuffle}
            onClick={toggleShuffle}
          >
            <ShuffleIcon />
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Previous track"
            disabled={!track}
            onClick={() => skip(-1)}
          >
            <SkipBackIcon />
          </Button>
          <Button
            size="icon"
            aria-label={music.playing ? "Pause" : "Play"}
            onClick={toggleMusic}
          >
            {music.playing ? <PauseIcon /> : <PlayIcon />}
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Next track"
            disabled={!track}
            onClick={() => skip(1)}
          >
            <SkipForwardIcon />
          </Button>
          <Volume2Icon className="ml-auto size-4 text-muted-foreground" />
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(music.volume * 100)}
            onChange={(event) =>
              setMusicVolume(Number(event.target.value) / 100)
            }
            aria-label="Volume"
            className="h-1.5 w-20 accent-primary"
          />
        </div>

        {music.problem && (
          <p className="text-xs text-destructive">{music.problem}</p>
        )}
      </div>
    </div>
  )
}
