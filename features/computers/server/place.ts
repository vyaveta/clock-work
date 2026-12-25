/**
 * Which copy of the app this is. The deployed site and a copy on someone's own computer can share a database, but
 * each has its own Inngest, where its runs wait. So a computer is connected to one copy and only gets the work of
 * that one: through another, the answer would never reach the run.
 */
export function thisPlace(
  env: Record<string, string | undefined> = process.env
) {
  if (!env.VERCEL_ENV)
    return env.NODE_ENV === "production" ? "self-hosted" : "development"
  return env.VERCEL_ENV === "preview"
    ? `preview:${env.VERCEL_GIT_COMMIT_REF ?? ""}`
    : env.VERCEL_ENV
}
