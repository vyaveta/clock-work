import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { parseIsoDuration, parseVideoId, watchUrl } from "../youtube/config"
import {
  addRanges,
  isWatched,
  playedBetween,
  resumeAt,
  timecode,
  unfinished,
  watchedPercent,
  type Range,
} from "./lib/video"
import type { TopicVideo } from "./types"

describe("YouTube links", () => {
  it("reads the video from the kinds of link YouTube gives out", () => {
    for (const link of [
      "https://www.youtube.com/watch?v=aqz-KE-bpKQ",
      "https://youtube.com/watch?list=PL1&v=aqz-KE-bpKQ&t=30s",
      "https://m.youtube.com/watch?v=aqz-KE-bpKQ",
      "https://youtu.be/aqz-KE-bpKQ?si=abc",
      "youtu.be/aqz-KE-bpKQ",
      "https://www.youtube.com/shorts/aqz-KE-bpKQ",
      "https://www.youtube.com/live/aqz-KE-bpKQ?feature=share",
      "https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ",
      "  https://music.youtube.com/watch?v=aqz-KE-bpKQ  ",
    ])
      assert.equal(parseVideoId(link), "aqz-KE-bpKQ", link)
  })

  it("refuses anything else", () => {
    for (const link of [
      "",
      "guitar lessons",
      "https://vimeo.com/123456",
      "https://youtube.com.evil.example/watch?v=aqz-KE-bpKQ",
      "https://evil.example/youtu.be/aqz-KE-bpKQ",
      "https://www.youtube.com/watch?v=short",
      "https://www.youtube.com/@channel",
      "https://www.youtube.com/playlist?list=PL1234567890",
    ])
      assert.equal(parseVideoId(link), null, link)
  })

  it("links back to the place reached", () => {
    assert.equal(
      watchUrl("aqz-KE-bpKQ", 125.7),
      "https://www.youtube.com/watch?v=aqz-KE-bpKQ&t=125s"
    )
    assert.equal(
      watchUrl("aqz-KE-bpKQ"),
      "https://www.youtube.com/watch?v=aqz-KE-bpKQ"
    )
  })

  it("reads lengths as the API writes them", () => {
    assert.equal(parseIsoDuration("PT1H2M3S"), 3723)
    assert.equal(parseIsoDuration("PT45S"), 45)
    assert.equal(parseIsoDuration("P1DT1M"), 86_460)
    assert.equal(parseIsoDuration("P0D"), 0)
    assert.equal(parseIsoDuration("nonsense"), 0)
  })
})

describe("what has been watched", () => {
  it("joins stretches that overlap or nearly touch", () => {
    assert.deepEqual(
      addRanges(
        [
          [0, 10],
          [30, 40],
        ],
        [
          [9, 15],
          [16, 20],
          [50, 60],
        ]
      ),
      [
        [0, 20],
        [30, 40],
        [50, 60],
      ]
    )
    assert.deepEqual(addRanges([[5, 5]], [[95, 130]], 100), [[95, 100]])
  })

  it("counts what was played, not what was skipped", () => {
    const at = (time: number, ms: number) => ({ time, at: ms })
    assert.deepEqual(playedBetween(at(10, 0), at(10.25, 250), 1), [10, 10.25])
    // A background tab is looked at once a minute.
    assert.deepEqual(playedBetween(at(10, 0), at(70, 60_000), 1), [10, 70])
    assert.equal(playedBetween(at(10, 0), at(90, 250), 1), null)
    assert.equal(playedBetween(at(90, 0), at(10, 250), 1), null)
    assert.equal(playedBetween(at(10, 0), at(10, 250), 1), null)
  })

  it("is watched with nine tenths of it seen, however it was seen", () => {
    const parts: Range[] = [
      [0, 50],
      [55, 96],
    ]
    assert.equal(watchedPercent({ watched: parts, duration: 100 }), 91)
    assert.equal(isWatched(parts, 100), true)
    assert.equal(isWatched([[0, 89]], 100), false)
    // Nothing is known about the length yet.
    assert.equal(isWatched([[0, 89]], 0), false)
    assert.equal(watchedPercent({ watched: [[0, 89]], duration: 0 }), 0)
  })

  it("carries on where it stopped, or starts again from the end", () => {
    assert.equal(resumeAt({ position: 125.8, duration: 600 }), 125)
    assert.equal(resumeAt({ position: 3, duration: 600 }), 0)
    assert.equal(resumeAt({ position: 595, duration: 600 }), 0)
    assert.equal(resumeAt({ position: 125, duration: 0 }), 125)
  })

  it("lists what to go back to, the last watched first", () => {
    const video = (videoId: string, over: Partial<TopicVideo>): TopicVideo => ({
      topicId: "t",
      videoId,
      title: videoId,
      channel: "",
      duration: 100,
      position: 10,
      watched: [[0, 10]],
      seconds: 10,
      completed: false,
      round: 0,
      addedAt: "2026-12-01T00:00:00.000Z",
      watchedAt: null,
      ...over,
    })
    const found = unfinished([
      video("older", { watchedAt: "2026-12-02T00:00:00.000Z" }),
      video("never", {}),
      video("done", {
        completed: true,
        watchedAt: "2026-12-09T00:00:00.000Z",
      }),
      video("newer", { watchedAt: "2026-12-03T00:00:00.000Z" }),
    ])
    assert.deepEqual(
      found.map((item) => item.videoId),
      ["newer", "older"]
    )
  })

  it("writes places in a video", () => {
    assert.equal(timecode(5), "0:05")
    assert.equal(timecode(125.9), "2:05")
    assert.equal(timecode(3729), "1:02:09")
  })
})
