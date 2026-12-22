/** A piece of music that can be played, with what its licence asks to be shown. */
export type Track = {
  id: string
  title: string
  artist: string
  seconds: number
  /** Short licence name, such as "CC BY 4.0". */
  license: string
  /** The licence's own page; empty for public domain. */
  licenseUrl: string
  /** The MP3 itself. */
  url: string
  /** Its page on Wikimedia Commons. */
  page: string
}

export const commonsPage = (file: string) =>
  `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(
    file.replace(/^File:/, "").replace(/ /g, "_")
  )}`
