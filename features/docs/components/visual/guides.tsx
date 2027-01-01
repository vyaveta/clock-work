import type { ComponentType } from "react"
import { KeeperGuide } from "./keeper-guide"
import { MoneyGuide } from "./money-guide"

/** The visual guide of each document that has one, by the document's name. Its name is in VISUAL (lib/groups.ts) too. */
export const GUIDES: Record<string, ComponentType> = {
  SECRET_KEEPER: KeeperGuide,
  MONEY: MoneyGuide,
}
