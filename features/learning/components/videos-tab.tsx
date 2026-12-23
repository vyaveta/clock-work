"use client"

import { useEffect, useRef, useState, type FormEvent } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import Link from "next/link"
import {
  CheckIcon,
  ExternalLinkIcon,
  RotateCcwIcon,
  SearchIcon,
  Trash2Icon,
} from "lucide-react"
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
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { searchPageUrl, watchUrl } from "@/features/youtube/config"
import { cn } from "@/lib/utils"
import { useTRPC } from "@/trpc/client"
import { timecode, unfinished, watchedPercent } from "../lib/video"
import type { LearningPlan, Topic, TopicVideo } from "../types"
import { Meter } from "./figures"
import { VideoPlayer } from "./video-player"
import { dropVideo, useVideoState, videoKey } from "./video-session"
import { VideoThumb } from "./video-thumb"

/** The video to show when none was picked: the one being watched, else the next one to watch. */
const firstUp = (videos: TopicVideo[]) =>
  unfinished(videos)[0] ?? videos.find((video) => !video.completed) ?? videos[0]

function progressText(video: TopicVideo) {
  const length = video.duration ? timecode(video.duration) : ""
  if (video.completed) return ["Watched", length].filter(Boolean).join(" · ")
  if (!video.watchedAt)
    return ["Not started", length].filter(Boolean).join(" · ")
  const place = `stopped at ${timecode(video.position)}`
  return `${watchedPercent(video)}% watched · ${place}${length ? ` of ${length}` : ""}`
}

/** A topic's videos: watch them here, carry on where you stopped, and add more. */
export function VideosTab({
  plan,
  topic,
  videoId,
  onVideo,
  suggestions,
  search,
  onClose,
}: {
  plan: LearningPlan
  topic: Topic
  videoId: string | null
  onVideo: (videoId: string | null) => void
  /** Searches the lesson suggests. */
  suggestions: string[]
  /** What to search for straight away, when it was picked on the lesson. */
  search: string
  /** Closes the panel, once the video has gone to the mini player. */
  onClose: () => void
}) {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const key = trpc.learning.videos.queryKey({ planId: plan.id })
  const videos = useQuery(
    trpc.learning.videos.queryOptions({ planId: plan.id })
  )
  const top = useRef<HTMLDivElement>(null)
  const [link, setLink] = useState("")

  const mine = (videos.data ?? []).filter((item) => item.topicId === topic.id)
  const current = mine.find((item) => item.videoId === videoId) ?? firstUp(mine)

  // A video picked or added further down is shown by the player at the top.
  const shown = current?.videoId
  useEffect(() => {
    if (shown) top.current?.scrollIntoView({ block: "start" })
  }, [shown])

  // A video played here counts as picked: finishing it must not swap another into its place.
  const player = useVideoState()
  const playingHere = Boolean(
    current &&
    player.played &&
    player.docked &&
    player.open?.key === videoKey(plan.id, current)
  )
  useEffect(() => {
    if (playingHere && shown && shown !== videoId) onVideo(shown)
  }, [playingHere, shown, videoId, onVideo])

  /** Shows a newer copy of one video, adding it when it is new. */
  const put = (video: TopicVideo) =>
    queryClient.setQueryData(key, (old) => {
      if (!old) return old
      const same = (item: TopicVideo) =>
        item.topicId === video.topicId && item.videoId === video.videoId
      return old.some(same)
        ? old.map((item) => (same(item) ? video : item))
        : [...old, video]
    })

  const failed = (title: string) => (error: { message: string }) => {
    toast.error(title, { description: error.message })
  }
  const add = useMutation(
    trpc.learning.addVideo.mutationOptions({
      onSuccess: (video) => {
        put(video)
        setLink("")
        onVideo(video.videoId)
      },
      onError: failed("Could not add the video"),
    })
  )
  const mark = useMutation(
    trpc.learning.markVideo.mutationOptions({
      onSuccess: put,
      onError: failed("Could not save that"),
    })
  )
  const remove = useMutation(
    trpc.learning.removeVideo.mutationOptions({
      onSuccess: (_, gone) => {
        dropVideo(gone.planId, gone.topicId, gone.videoId)
        queryClient.setQueryData(key, (old) =>
          old?.filter(
            (item) =>
              item.topicId !== gone.topicId || item.videoId !== gone.videoId
          )
        )
        onVideo(null)
      },
      onError: failed("Could not remove the video"),
    })
  )

  const addLink = (value: string, duration?: number) =>
    add.mutate({
      planId: plan.id,
      topicId: topic.id,
      link: value,
      duration,
    })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (link.trim()) addLink(link)
  }

  if (videos.isLoading) return <Skeleton className="h-64 w-full" />
  if (videos.error)
    return <p className="text-sm text-destructive">{videos.error.message}</p>

  const ids = current && {
    planId: plan.id,
    topicId: topic.id,
    videoId: current.videoId,
  }

  return (
    <div ref={top} className="space-y-6">
      {current && ids && (
        <section className="space-y-3">
          <VideoPlayer
            planId={plan.id}
            video={current}
            picked={current.videoId === videoId}
            onPlayHere={() => onVideo(current.videoId)}
            onMinimise={onClose}
          />
          <div>
            <h3 className="text-sm font-semibold">{current.title}</h3>
            <p className="text-xs text-muted-foreground">
              {[current.channel, progressText(current)]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          <Meter
            value={watchedPercent(current)}
            label="How much of this video you have watched"
          />
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="sm"
              variant="outline"
              disabled={mark.isPending}
              onClick={() =>
                mark.mutate({ ...ids, completed: !current.completed })
              }
            >
              {current.completed ? <RotateCcwIcon /> : <CheckIcon />}
              {current.completed ? "Start over" : "Mark as watched"}
            </Button>
            <Button size="sm" variant="ghost" asChild>
              <a
                href={watchUrl(current.videoId, current.position)}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLinkIcon />
                YouTube
              </a>
            </Button>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button size="sm" variant="ghost" className="ml-auto">
                  <Trash2Icon />
                  Remove
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Remove this video?</AlertDialogTitle>
                  <AlertDialogDescription>
                    What you have watched of it is forgotten. Study time already
                    logged stays.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Keep it</AlertDialogCancel>
                  <AlertDialogAction
                    variant="destructive"
                    onClick={() => remove.mutate(ids)}
                  >
                    Remove
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </section>
      )}

      {mine.length > 1 && (
        <section>
          <h3 className="mb-2 text-sm font-semibold">
            {mine.filter((item) => item.completed).length} of {mine.length}{" "}
            videos watched
          </h3>
          <ul data-pika="free" className="space-y-1.5">
            {mine.map((item) => (
              <li key={item.videoId}>
                <button
                  type="button"
                  onClick={() => onVideo(item.videoId)}
                  aria-current={item.videoId === current?.videoId}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-lg border p-2 text-left transition-colors hover:border-primary/60",
                    item.videoId === current?.videoId &&
                      "border-primary bg-primary/5"
                  )}
                >
                  <VideoThumb
                    videoId={item.videoId}
                    percent={watchedPercent(item)}
                  />
                  <span className="min-w-0">
                    <span className="line-clamp-2 text-sm">{item.title}</span>
                    <span className="block text-xs text-muted-foreground">
                      {progressText(item)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-3">
        <h3 className="text-sm font-semibold">
          {mine.length ? "Add another video" : "Add a video"}
        </h3>
        <form onSubmit={submit} className="flex gap-2">
          <Input
            value={link}
            onChange={(event) => setLink(event.target.value)}
            placeholder="Paste a YouTube link"
            aria-label="YouTube link"
          />
          <Button type="submit" disabled={!link.trim() || add.isPending}>
            {add.isPending && <Spinner />}
            Add
          </Button>
        </form>
        <VideoSearch
          initial={search}
          fallback={`${plan.title} ${topic.title}`.slice(0, 150)}
          suggestions={suggestions}
          saved={new Set(mine.map((item) => item.videoId))}
          adding={add.isPending}
          onAdd={addLink}
          onWatch={onVideo}
        />
      </section>
    </div>
  )
}

/** Search YouTube from here, with the person's own key; without one, on youtube.com. */
function VideoSearch({
  initial,
  fallback,
  suggestions,
  saved,
  adding,
  onAdd,
  onWatch,
}: {
  initial: string
  fallback: string
  suggestions: string[]
  saved: Set<string>
  adding: boolean
  onAdd: (link: string, duration: number) => void
  onWatch: (videoId: string) => void
}) {
  const trpc = useTRPC()
  const ready = useQuery(trpc.learning.youtubeReady.queryOptions())
  const [text, setText] = useState(initial || fallback)
  const [query, setQuery] = useState(initial)
  const results = useQuery(
    trpc.learning.searchVideos.queryOptions(
      { query },
      {
        enabled: ready.data === true && query.trim().length >= 2,
        // A search uses part of the day's quota: the answer is kept, and a failure is not tried again by itself.
        staleTime: 60 * 60 * 1000,
        gcTime: 60 * 60 * 1000,
        retry: false,
        refetchOnWindowFocus: false,
      }
    )
  )

  const pick = (value: string) => {
    setText(value)
    setQuery(value.trim())
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (ready.data) pick(text)
    else window.open(searchPageUrl(text), "_blank", "noopener")
  }

  return (
    <div className="space-y-2">
      <form onSubmit={submit} className="flex gap-2">
        <Input
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={150}
          aria-label="Search for videos"
        />
        <Button
          type="submit"
          variant="outline"
          disabled={ready.isLoading || text.trim().length < 2}
        >
          {ready.data ? <SearchIcon /> : <ExternalLinkIcon />}
          {ready.data ? "Search" : "Search YouTube"}
        </Button>
      </form>

      {suggestions.length > 0 && (
        <div data-pika="free" className="flex flex-wrap gap-1.5">
          {suggestions.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => pick(suggestion)}
              className="rounded-full border px-2.5 py-0.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              {suggestion}
            </button>
          ))}
        </div>
      )}

      {ready.data === false && (
        <p className="text-xs text-muted-foreground">
          To see results here, save a free{" "}
          <Link
            href="/credentials/new?type=YOUTUBE&from=step"
            target="_blank"
            className="font-medium text-foreground underline underline-offset-2"
          >
            YouTube API key
          </Link>
          . Without one, search on YouTube and paste the link above.
        </p>
      )}

      {results.isFetching && <Skeleton className="h-24 w-full" />}
      {results.error && (
        <p className="text-xs text-destructive">{results.error.message}</p>
      )}
      {results.data?.length === 0 && (
        <p className="text-xs text-muted-foreground">
          Nothing found. Try other words.
        </p>
      )}
      {results.data && results.data.length > 0 && (
        <ul className="space-y-2">
          {results.data.map((found) => (
            <li key={found.videoId} className="flex items-center gap-3">
              <VideoThumb videoId={found.videoId} />
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-sm">{found.title}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {found.channel} · {timecode(found.duration)}
                </p>
              </div>
              {saved.has(found.videoId) ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => onWatch(found.videoId)}
                >
                  Watch
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  data-pika="ask"
                  disabled={adding}
                  onClick={() => onAdd(watchUrl(found.videoId), found.duration)}
                >
                  Add
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
