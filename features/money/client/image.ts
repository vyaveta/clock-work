/** A screenshot, made small enough to send. */
import { toBase64 } from "@/features/pika/lib/pcm"
import { LIMITS } from "../options"
import { MoneyProblem, type Upload } from "./api"

/** The small print with the transaction IDs is still easy to read at this size. */
const LONGEST = 2000
/** Tried one after another until it fits. */
const TRIES = [
  { longest: LONGEST, quality: 0.85 },
  { longest: 1600, quality: 0.8 },
  { longest: 1200, quality: 0.7 },
]
/** Drawn by this browser, so an enormous file would stop the page. */
const LARGEST = 30_000_000

const unreadable = () =>
  new MoneyProblem(
    "That picture can't be opened here. A screenshot as PNG or JPEG works.",
    0
  )

/**
 * The picture as a JPEG. Drawing it again also leaves out what a photo says about where it was taken.
 */
export async function shrink(file: Blob): Promise<Upload> {
  if (file.size > LARGEST)
    throw new MoneyProblem("That picture is too large.", 0)
  const picture = await createImageBitmap(file).catch(() => {
    throw unreadable()
  })
  try {
    for (const { longest, quality } of TRIES) {
      const scale = Math.min(
        1,
        longest / Math.max(picture.width, picture.height)
      )
      const canvas = document.createElement("canvas")
      canvas.width = Math.max(1, Math.round(picture.width * scale))
      canvas.height = Math.max(1, Math.round(picture.height * scale))
      const context = canvas.getContext("2d")
      if (!context) throw unreadable()
      // What is see-through in a PNG would be black in a JPEG.
      context.fillStyle = "#fff"
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.imageSmoothingQuality = "high"
      context.drawImage(picture, 0, 0, canvas.width, canvas.height)
      const made = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", quality)
      )
      if (!made) throw unreadable()
      if (made.size <= LIMITS.image)
        return {
          type: "image/jpeg",
          data: toBase64(new Uint8Array(await made.arrayBuffer())),
        }
    }
  } finally {
    picture.close()
  }
  throw new MoneyProblem("That picture is too large.", 0)
}

/** For showing it before it is kept anywhere. */
export const previewOf = ({ type, data }: Upload) =>
  `data:${type};base64,${data}`

/** The first picture among what was dropped, pasted or picked. */
export const pictureIn = (files: Iterable<File> | null | undefined) =>
  [...(files ?? [])].find(({ type }) => type.startsWith("image/")) ?? null
