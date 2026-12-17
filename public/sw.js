/*
 * Clock Work's service worker. It does two things, both for push notifications: it shows a message when the
 * server sends one, and it opens the right page when someone clicks it. It doesn't cache anything or handle
 * page requests, so it can never serve an out-of-date page. Documented in documentation/NOTIFICATIONS.md.
 *
 * It is only registered when someone turns push on in Settings, and it is removed when they turn it off.
 */

const NOTIFICATIONS_PAGE = "/notifications"

/**
 * Where a click leads: a page of this site, or an https address. Anything else (javascript:, data:, http:,
 * a link that can't be read) opens the notifications list instead.
 */
function targetOf(value) {
  // A missing address would otherwise be read as "this site's front page"; the notifications list is the better place.
  if (typeof value === "string" && value.trim()) {
    try {
      const url = new URL(value, self.location.origin)
      if (url.origin === self.location.origin || url.protocol === "https:") return url
    } catch {
      // An address that can't be read falls through to the notifications list.
    }
  }
  return new URL(NOTIFICATIONS_PAGE, self.location.origin)
}

/** What the server sent: JSON with a title, body, url and tag. Anything unreadable still gets a message, which browsers require. */
function readMessage(event) {
  let data = {}
  if (event.data) {
    try {
      data = event.data.json()
    } catch {
      try {
        data = { body: event.data.text() }
      } catch {
        data = {}
      }
    }
  }
  if (!data || typeof data !== "object") data = {}
  return {
    title: typeof data.title === "string" && data.title.trim() ? data.title.slice(0, 120) : "Clock Work",
    body: typeof data.body === "string" ? data.body.slice(0, 240) : "",
    tag: typeof data.tag === "string" && data.tag ? data.tag.slice(0, 100) : undefined,
    url: targetOf(data.url).href,
  }
}

self.addEventListener("push", (event) => {
  const message = readMessage(event)
  event.waitUntil(
    self.registration.showNotification(message.title, {
      body: message.body,
      // A message with the same tag replaces the one on screen instead of stacking up.
      tag: message.tag,
      icon: "/favicon.ico",
      data: { url: message.url },
    }),
  )
})

self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  const target = targetOf(event.notification.data && event.notification.data.url)

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true })
      const sameSite = target.origin === self.location.origin
      // A page of Clock Work that is already open is brought forward and sent there, instead of opening a second one.
      if (sameSite) {
        for (const client of windows) {
          if (new URL(client.url).origin !== self.location.origin) continue
          try {
            await client.focus()
            if ("navigate" in client) await client.navigate(target.href)
            return
          } catch {
            // This window can't be reused; open a new one below.
          }
        }
      }
      await self.clients.openWindow(target.href)
    })(),
  )
})
