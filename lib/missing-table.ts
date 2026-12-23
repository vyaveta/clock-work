/**
 * Whether the app's database doesn't have a table or a column yet: an update of it was not applied. What needs the
 * new table can then do without it, and say what to run, while the rest of the app works on.
 */
export const isMissingTable = (error: unknown) =>
  /^P202[12]$/.test(String((error as { code?: unknown } | null)?.code ?? ""))
