/** The music player, and light and dark mode. */
import type { Step } from "../commands"
import { act, choose, GUESS, type Understanding } from "../meaning"
import { pick, STATION_CHOICES } from "../names"
import { matches, toNumber, trimWords, type Word } from "../text"
import { bare } from "../words"

const MUSIC =
  "(music|song|songs|track|tracks|tune|tunes|sound|sounds|audio|player|radio)"

export function music(words: Word[]): Understanding | null {
  const control = (
    action: Extract<Step, { do: "control_music" }>["with"]["action"],
    volume?: number
  ) =>
    act({
      do: "control_music",
      with: { action, ...(volume === undefined ? {} : { volume }) },
    })

  const level = matches(
    words,
    "(set|change|turn|put|make)? (the|my)? (music|sound)? volume (up|down)? (to|at)? {n#} (percent)?",
    "(set|turn|put) (the|my)? (music|song|sound) (up|down)? (to|at) {n#} (percent)?"
  )
  const wanted = toNumber(level?.n)
  if (wanted !== null) return control("volume", Math.min(100, wanted))
  if (
    matches(
      words,
      "(max|maximum|full) volume",
      "volume (max|maximum|full)",
      "(turn|crank) (it|the music) all the way up"
    )
  )
    return control("volume", 100)
  if (matches(words, "half volume", "volume (to)? half"))
    return control("volume", 50)

  if (
    matches(
      words,
      "(louder|volume up|turn it up|more volume)",
      "(turn|crank) up (the)? (music|volume|sound)",
      "turn (the)? (music|volume|sound) up",
      "(increase|raise|up) (the)? (music)? volume",
      "make (it|the music) louder"
    )
  )
    return control("louder")
  if (
    matches(
      words,
      "(quieter|softer|volume down|turn it down|less volume|lower)",
      "turn down (the)? (music|volume|sound)",
      "turn (the)? (music|volume|sound) down",
      "(decrease|lower|reduce|drop) (the)? (music)? (volume|music|sound)",
      "make (it|the music) (quieter|softer)"
    )
  )
    return control("quieter")

  if (
    matches(
      words,
      "(next|skip)",
      "(next|skip) (this|the|a|to the next|to next)? (song|track|one|tune)",
      "(play|go to|change to) (the)? next (song|track|one)?",
      "change (the)? (song|track|music)",
      "(another|different) (song|track)"
    )
  )
    return control("next")
  if (
    matches(
      words,
      "(previous|last) (song|track|one)",
      "(play|go to|go back to|back to) (the)? (previous|last) (song|track|one)",
      "go back (a|one) (song|track)"
    )
  )
    return control("previous")

  if (
    matches(
      words,
      "pause",
      `(pause|mute|hold) (the|this|my)? ${MUSIC}`,
      `(pause|mute) it`
    )
  )
    return control("pause")
  if (
    matches(
      words,
      `(stop|end|kill|close|shut off|turn off|switch off|cut) (the|this|my|playing)? ${MUSIC}`,
      `turn (the|my)? ${MUSIC} off`,
      `stop playing (the)? ${MUSIC}?`,
      `(no more|enough) ${MUSIC}`
    )
  )
    return control("stop")
  if (
    matches(
      words,
      "(resume|unpause|continue)",
      `(resume|unpause|continue|unmute) (the|my|playing)? ${MUSIC}`
    )
  )
    return control("resume")

  const play = matches(
    words,
    "(play|put on|listen to|hear) (me)? (some|the|a|my|any)? {what}",
    "(start|turn on|switch on|open) (some|the|a|my)? {what}",
    "(play|music)"
  )
  if (!play) return null
  if (!play.what) return act({ do: "play_music", with: {} })
  const what = trimWords(bare(play.what), ["something", "anything"], ["one"])
  const match = pick(what, STATION_CHOICES)
  if (match && "item" in match)
    return act({ do: "play_music", with: { station: match.item.id } })
  if (!what.length || matches(what, `(focus|background|good|nice)? ${MUSIC}`))
    return act({ do: "play_music", with: {} })
  // "play drake": say what there is. "start the engine" isn't about music at all.
  return /^(play|listen|hear)$/.test(words[0].text)
    ? choose(
        "I only have these. Which one?",
        STATION_CHOICES.map((item) => ({
          do: "play_music",
          with: { station: item.id },
        })),
        GUESS
      )
    : null
}

export function theme(words: Word[]): Understanding | null {
  const set = (theme: "light" | "dark" | "system" | "toggle") =>
    act({ do: "set_theme", with: { theme } })
  const DARK = "(dark|night|black)"
  const LIGHT = "(light|day|bright|white)"
  const TO =
    "(turn on|switch to|enable|use|go|set|change to|activate|make it|go to|put on|turn)"
  if (
    matches(
      words,
      `${DARK} (mode|theme)?`,
      `${TO} (the)? ${DARK} (mode|theme)?`,
      `(set|change|switch) (the)? (theme|mode|app) to ${DARK} (mode|theme)?`,
      `(turn|switch) (the)? ${DARK} (mode|theme) on`,
      `(turn off|disable) (the)? ${LIGHT} (mode|theme)`,
      "(turn off the lights|lights off)"
    )
  )
    return set("dark")
  if (
    matches(
      words,
      `${LIGHT} (mode|theme)?`,
      `${TO} (the)? ${LIGHT} (mode|theme)?`,
      `(set|change|switch) (the)? (theme|mode|app) to ${LIGHT} (mode|theme)?`,
      `(turn|switch) (the)? ${DARK} (mode|theme) off`,
      `(turn off|disable) (the)? ${DARK} (mode|theme)`,
      "(turn on the lights|lights on)"
    )
  )
    return set("light")
  if (
    matches(
      words,
      `${TO}? (the)? (system|device|automatic|default) (theme|mode)`
    )
  )
    return set("system")
  if (
    matches(
      words,
      "(toggle|switch|change|flip) (the)? (theme|color theme|colors|dark mode|light mode|mode)"
    )
  )
    return set("toggle")
  return null
}
