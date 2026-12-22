import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { commonsSearchUrl, commonsTracks } from "./lib/commons"
import { playOrder, stepIn } from "./lib/playlist"
import { STATIONS } from "./lib/stations"

describe("play order", () => {
  it("goes round the list both ways", () => {
    const order = playOrder(3, 0, false)
    assert.equal(stepIn(order, 2, 1), 0)
    assert.equal(stepIn(order, 0, -1), 2)
  })

  it("mixes the rest after the one playing", () => {
    let turn = 0
    const order = playOrder(5, 3, true, () => [0.9, 0.1, 0.5][turn++] ?? 0)
    assert.equal(order[0], 3)
    assert.deepEqual([...order].sort(), [0, 1, 2, 3, 4])
  })
})

describe("the stations", () => {
  const tracks = STATIONS.flatMap((station) => station.tracks)

  it("only holds MP3s from Wikimedia, each with its credit", () => {
    for (const track of tracks) {
      assert.match(track.url, /^https:\/\/upload\.wikimedia\.org\/.+\.mp3$/)
      assert.match(
        track.page,
        /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/
      )
      assert.ok(track.title && track.artist && track.seconds > 45, track.id)
      // Every licence here allows use in an app; none may forbid commercial use.
      assert.match(track.license, /^(CC0|Public domain|CC BY(-SA)? \d\.\d)$/)
      if (track.license.startsWith("CC BY"))
        assert.match(track.licenseUrl, /^https:\/\/creativecommons\.org\//)
    }
  })

  it("holds each track once", () => {
    assert.equal(new Set(tracks.map((track) => track.id)).size, tracks.length)
  })
})

const page = (title: string, extra: Record<string, unknown> = {}) => ({
  title,
  index: 1,
  videoinfo: [
    {
      duration: 120.4,
      mime: "application/ogg",
      url: "https://upload.wikimedia.org/a.ogg",
      extmetadata: {
        LicenseShortName: { value: "CC BY 4.0" },
        LicenseUrl: { value: "http://creativecommons.org/licenses/by/4.0" },
        Artist: { value: '<a href="//x">Purr &amp; Co</a>' },
      },
      derivatives: [
        { type: "audio/ogg", src: "https://upload.wikimedia.org/a.ogg" },
        {
          type: "audio/mpeg",
          src: "https://upload.wikimedia.org/a.mp3?utm_source=x",
        },
      ],
      ...extra,
    },
  ],
})

describe("searching Wikimedia Commons", () => {
  it("asks for audio in a way a browser on another site may read", () => {
    const url = new URL(commonsSearchUrl("rain & waves"))
    assert.equal(url.searchParams.get("origin"), "*")
    assert.equal(
      url.searchParams.get("gsrsearch"),
      "filetype:audio rain & waves"
    )
  })

  it("reads a track with its MP3, plain credit and licence", () => {
    const [track] = commonsTracks({
      query: { pages: [page("File:Green Tea.ogg")] },
    })
    assert.equal(track.title, "Green Tea")
    assert.equal(track.artist, "Purr & Co")
    assert.equal(track.url, "https://upload.wikimedia.org/a.mp3")
    assert.equal(track.seconds, 120)
    assert.equal(
      track.licenseUrl,
      "https://creativecommons.org/licenses/by/4.0"
    )
    assert.equal(
      track.page,
      "https://commons.wikimedia.org/wiki/File:Green_Tea.ogg"
    )
  })

  it("leaves out short clips, files without an MP3 and other hosts", () => {
    const tracks = commonsTracks({
      query: {
        pages: [
          page("File:Short.ogg", { duration: 3 }),
          page("File:NoMp3.ogg", { derivatives: [] }),
          page("File:Elsewhere.ogg", {
            derivatives: [
              { type: "audio/mpeg", src: "https://example.com/a.mp3" },
            ],
          }),
          page("File:NoLicence.ogg", { extmetadata: {} }),
        ],
      },
    })
    assert.deepEqual(tracks, [])
  })

  it("says when the search is busy", () => {
    assert.throws(
      () => commonsTracks({ error: { code: "cirrussearch-too-busy-error" } }),
      /busy/
    )
    assert.deepEqual(commonsTracks({}), [])
  })
})
