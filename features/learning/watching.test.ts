import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { PLAYER_STATE, createWatching, type Loop } from "./lib/watching"
import type { WatchReport } from "./types"

const { playing, paused, ended } = PLAYER_STATE

/** A player and a clock moved by hand, watching a ten minute video from the start. */
function setup(video: Partial<{ position: number; duration: number }> = {}) {
  let time = video.position ?? 0
  let at = 1_000_000
  let running = false
  const sent: WatchReport[] = []
  const jumps: number[] = []
  const context = { today: "2026-12-22", timing: false, loop: {} as Loop }
  let failing = false
  let starts = 0

  const player = {
    getCurrentTime: () => time,
    getDuration: () => 600,
    getPlaybackRate: () => 1,
    seekTo: (seconds: number) => {
      jumps.push(seconds)
      time = seconds
    },
    playVideo: () => {},
  }
  const watching = createWatching({
    planId: "plan",
    video: {
      topicId: "topic",
      videoId: "aqz-KE-bpKQ",
      round: 0,
      position: video.position ?? 0,
      duration: video.duration ?? 600,
    },
    send: async (report) => {
      if (failing) throw new Error("offline")
      sent.push(report)
    },
    context: () => context,
    onStart: () => starts++,
    now: () => at,
  })
  watching.use(player)

  return {
    watching,
    player,
    sent,
    jumps,
    context,
    starts: () => starts,
    fail: (value: boolean) => (failing = value),
    play() {
      running = true
      watching.changed(playing)
    },
    pause(state: number = paused) {
      running = false
      watching.changed(state)
    },
    /** Time passing, looked at four times a second as in the app. */
    wait(seconds: number) {
      for (let step = 0; step < seconds * 4; step++) {
        at += 250
        if (running) time += 0.25
        watching.tick()
      }
    },
    jump(seconds: number) {
      time = seconds
    },
  }
}

/** Lets a failed delivery be noticed. */
const settle = () => new Promise((resolve) => setImmediate(resolve))

describe("counting what is watched", () => {
  it("reports what was played, not what was skipped over", () => {
    const video = setup()
    video.play()
    video.wait(5)
    video.jump(300)
    video.wait(5)
    video.pause()
    const ranges = video.sent.flatMap((report) => report.ranges)
    const played = ranges.reduce((sum, [from, to]) => sum + to - from, 0)
    assert.ok(played > 9 && played <= 10.5, `played ${played}`)
    assert.ok(ranges.every(([from, to]) => to <= 6 || from >= 299))
    assert.equal(Math.round(video.sent.at(-1)!.position), 305)
    assert.equal(video.starts(), 1)
  })

  it("sends every ten seconds while playing", () => {
    const video = setup()
    video.play()
    video.wait(25)
    assert.equal(video.sent.length, 2)
  })

  it("keeps a report that could not be delivered for the next one", async () => {
    const video = setup()
    video.fail(true)
    video.play()
    video.wait(5)
    video.pause()
    await settle()
    video.fail(false)
    video.watching.flush()
    assert.equal(video.sent.length, 1)
    assert.ok(video.sent[0].ranges[0][1] >= 4.5)
    assert.ok(video.sent[0].seconds >= 4.5)
  })

  it("saves a jump made while paused", () => {
    const video = setup()
    video.play()
    video.wait(3)
    video.pause()
    video.jump(120)
    video.wait(11)
    assert.equal(video.sent.at(-1)!.position, 120)
    assert.deepEqual(video.sent.at(-1)!.ranges, [])
  })

  it("leaves the seconds to the focus timer while it runs", () => {
    const video = setup()
    video.context.timing = true
    video.play()
    video.wait(5)
    video.pause()
    assert.equal(video.sent.at(-1)!.seconds, 0)
    assert.ok(video.sent.at(-1)!.ranges.length > 0)
  })

  it("sends nothing before today's date is known", () => {
    const video = setup()
    video.context.today = ""
    video.play()
    video.wait(30)
    assert.equal(video.sent.length, 0)
    video.context.today = "2026-12-22"
    video.pause()
    assert.equal(video.sent.length, 1)
  })

  it("goes back to the start of a repeated part", () => {
    const video = setup()
    video.context.loop = { from: 2, to: 6 }
    video.play()
    video.wait(7)
    assert.deepEqual(video.jumps, [2])
  })

  it("starts a repeated part again when the video ends", () => {
    const video = setup({ position: 595 })
    video.context.loop = { from: 590 }
    video.play()
    video.wait(5)
    video.pause(ended)
    assert.deepEqual(video.jumps, [590])
  })

  it("keeps its count when the player is made anew", () => {
    const video = setup()
    video.play()
    video.wait(4)
    video.watching.flush()
    video.watching.use(null)
    video.wait(5)
    video.watching.use(video.player)
    video.play()
    video.wait(3)
    video.pause()
    const played = video.sent
      .flatMap((report) => report.ranges)
      .reduce((sum, [from, to]) => sum + to - from, 0)
    assert.ok(played > 6 && played <= 7.5, `played ${played}`)
    assert.equal(video.starts(), 1)
  })
})
