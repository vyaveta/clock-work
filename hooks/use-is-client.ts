import { useSyncExternalStore } from "react"

const noop = () => () => {}

/** False while rendering on the server and hydrating, then true: for what only the browser knows. */
export const useIsClient = () => useSyncExternalStore(noop, () => true, () => false)
