/**
 * Gemini models with a free tier. Google does not say this in its Models API, so keep the list aligned with its
 * published Gemini API pricing page.
 */
export const GEMINI_FREE_TIER: ReadonlySet<string> = new Set([
  "gemini-3.6-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-2.5-flash-lite",
])
