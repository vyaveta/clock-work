import "server-only";

export const STATE_COOKIE = "meta_oauth_state";
export const RETURN_COOKIE = "meta_oauth_return";
/** The Meta app credential the flow was started with. */
export const APP_COOKIE = "meta_oauth_app";
export const MESSAGE_SOURCE = "clock-work-meta";

/** The address the browser used, so the callback lands on the same host (localhost, a tunnel or the real domain). */
export function requestOrigin(request: Request) {
    const url = new URL(request.url);
    const host = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
    const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
    return host ? `${proto || url.protocol.replace(":", "")}://${host}` : url.origin;
}

export const callbackUrl = (origin: string) => `${origin}/api/meta/callback`;

/** Only same-site paths, so the redirect cannot be pointed at another website. */
export const safeReturnPath = (value: string | null | undefined) =>
    value && value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\") ? value : "/workflows";

export type ConnectResult = { ok: true; pages: number; instagram: number } | { ok: false; error: string };

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/**
 * The page shown at the end of the flow. In the popup it hands the result to the
 * editor and closes; opened as a full page, it goes back to where the user was.
 */
export function resultPage(origin: string, result: ConnectResult, returnTo: string, status = 200) {
    const title = result.ok ? "Facebook connected" : "Facebook was not connected";
    const message = result.ok
        ? `${result.pages} Page${result.pages === 1 ? "" : "s"} and ${result.instagram} Instagram account${result.instagram === 1 ? "" : "s"} connected. You can close this window.`
        : result.error;
    const payload = JSON.stringify({ source: MESSAGE_SOURCE, ...result }).replace(/</g, "\\u003c");
    const target = JSON.stringify(origin).replace(/</g, "\\u003c");
    const back = JSON.stringify(returnTo).replace(/</g, "\\u003c");

    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
  :root { color-scheme: light dark; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; font: 15px/1.5 system-ui, sans-serif; background: Canvas; color: CanvasText; }
  main { max-width: 26rem; padding: 2rem; text-align: center; }
  h1 { font-size: 1.15rem; margin: 0 0 .5rem; }
  p { margin: 0; opacity: .75; }
  a { color: inherit; }
</style>
</head>
<body>
<main>
  <h1>${escapeHtml(title)}</h1>
  <p>${escapeHtml(message)}</p>
  <p style="margin-top:1rem"><a href="${escapeHtml(returnTo)}">Back to Clock Work</a></p>
</main>
<script>
  (function () {
    var result = ${payload};
    if (window.opener && !window.opener.closed) {
      window.opener.postMessage(result, ${target});
      setTimeout(function () { window.close(); }, ${result.ok ? 300 : 2500});
    } else {
      var back = ${back};
      var url = new URL(back, window.location.origin);
      url.searchParams.set("meta", result.ok ? "connected" : "failed");
      setTimeout(function () { window.location.replace(url.toString()); }, ${result.ok ? 600 : 4000});
    }
  })();
</script>
</body>
</html>`;
    return new Response(html, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
