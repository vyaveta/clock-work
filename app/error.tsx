"use client"

// Catches what the pages and layouts below the root layout throw (the sign-in pages, and the dashboard layout itself
// if it fails). The dashboard pages have their own, one level down, so the sidebar stays.
import { RouteError } from "@/components/error/route-error"

export default RouteError
