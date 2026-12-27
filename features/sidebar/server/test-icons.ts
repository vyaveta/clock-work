import { createRequire } from "node:module"

/**
 * For tests, imported before anything else: the list of pages holds their icons, and the icons ask React for something
 * that its server half doesn't have. In the app Next.js keeps the two apart.
 */
const react = createRequire(import.meta.url)("react")
react.createContext ??= () => ({})
