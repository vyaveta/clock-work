import type { MetadataRoute } from "next"
import { APP_DESCRIPTION, APP_NAME } from "@/config/site"

/**
 * Lets a browser install Clock Work as an app (its own window, home screen icon and splash screen). The icons are
 * made from the logo; the "maskable" one is a full square the phone can cut to any shape. Documented in documentation/APP_METADATA.md.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: APP_NAME,
    short_name: APP_NAME,
    description: APP_DESCRIPTION,
    start_url: "/workflows",
    scope: "/",
    display: "standalone",
    background_color: "#f7f8f3",
    theme_color: "#03301d",
    categories: ["productivity", "business"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  }
}
