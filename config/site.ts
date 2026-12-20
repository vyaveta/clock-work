/**
 * What the app calls itself, in one place: the page metadata (app/layout.tsx), the installed-app manifest
 * (app/manifest.ts) and the share image's text all read it. Documented in documentation/APP_METADATA.md.
 */

export const APP_NAME = "Clock Work"
export const APP_TAGLINE = "Visual workflow automation"
export const APP_DESCRIPTION =
  "Build workflows on a canvas: connect triggers to actions (email, AI, Google, chat apps, databases and web scraping) and let them run as reliable background jobs."

const FALLBACK_URL = "http://localhost:3000"

/**
 * The address the app is served at, which makes the links in share cards complete. NEXT_PUBLIC_APP_URL is set per
 * deployment (the approval and asset links use it too); without it, or when it is not an address, this is localhost.
 */
export function siteUrl(env: string | undefined = process.env.NEXT_PUBLIC_APP_URL): URL {
  const value = env?.trim()
  if (!value) return new URL(FALLBACK_URL)
  try {
    const url = new URL(value)
    return url.protocol === "http:" || url.protocol === "https:" ? url : new URL(FALLBACK_URL)
  } catch {
    return new URL(FALLBACK_URL)
  }
}
