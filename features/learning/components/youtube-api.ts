/** YouTube's own player, loaded from YouTube the first time a video is opened. Only what the app uses is typed. */

export type YouTubePlayer = {
  playVideo(): void
  seekTo(seconds: number, allowSeekAhead: boolean): void
  getCurrentTime(): number
  getDuration(): number
  getPlaybackRate(): number
  setPlaybackRate(rate: number): void
  destroy(): void
}

type YouTubeApi = {
  Player: new (
    element: HTMLElement,
    options: {
      videoId: string
      host: string
      width: string
      height: string
      playerVars: Record<string, string | number>
      events: {
        onReady?: () => void
        onStateChange?: (event: { data: number }) => void
        onPlaybackRateChange?: (event: { data: number }) => void
        onError?: (event: { data: number }) => void
      }
    }
  ) => YouTubePlayer
}

declare global {
  interface Window {
    YT?: YouTubeApi
    onYouTubeIframeAPIReady?: () => void
  }
}

export const PLAYER_STATE = { ended: 0, playing: 1, paused: 2 } as const

export function playerProblem(code: number) {
  if (code === 101 || code === 150)
    return "The owner of this video does not let it play outside YouTube."
  if (code === 100) return "This video was removed or made private."
  return "YouTube could not play this video here."
}

let loading: Promise<YouTubeApi> | null = null

export function loadYouTube() {
  loading ??= new Promise<YouTubeApi>((resolve, reject) => {
    if (window.YT?.Player) return resolve(window.YT)
    const before = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      before?.()
      resolve(window.YT!)
    }
    const script = document.createElement("script")
    script.src = "https://www.youtube.com/iframe_api"
    script.onerror = () => {
      // So that the next video tries again.
      loading = null
      script.remove()
      reject(new Error("The YouTube player could not load."))
    }
    document.head.append(script)
  })
  return loading
}
