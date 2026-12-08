/** Rules for what a public workflow shows in Explore, shared by the share dialog and the server. */

export const MAX_DESCRIPTION_LENGTH = 300
export const MAX_TAGS = 5
export const MAX_TAG_LENGTH = 24

/** "Job Search!" and "#job_search" both become "job-search". Empty when nothing usable is left. */
export const normalizeTag = (value: string) => value
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-/, "")
    .slice(0, MAX_TAG_LENGTH)
    .replace(/-$/, "")

/** Normalized, without duplicates or empty ones, in the order given. */
export const normalizeTags = (values: string[]) => [...new Set(values.map(normalizeTag).filter(Boolean))]

/** Trimmed, with Windows line breaks and runs of blank lines tidied. */
export const normalizeDescription = (value: string) => value
    .replace(/\r\n?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
