/** The parts of the Settings page, each at an address of its own. The menu there and the page header read this list. */
export const SETTINGS_PARTS = [
  { href: "/settings", label: "Appearance", group: "General" },
  { href: "/settings/sidebar", label: "Sidebar", group: "General" },
  {
    href: "/settings/shortcuts",
    label: "Keyboard shortcuts",
    group: "General",
  },
  {
    href: "/settings/notifications",
    label: "Notifications",
    group: "Features",
  },
  { href: "/settings/editor", label: "Workflow editor", group: "Features" },
  { href: "/settings/computers", label: "Your computers", group: "Features" },
] as const

/** Addresses from before Settings had parts, which are still in messages people were sent. */
export const OLD_ADDRESSES: Record<string, string> = {
  "#notifications": "/settings/notifications",
  "#computers": "/settings/computers",
}
