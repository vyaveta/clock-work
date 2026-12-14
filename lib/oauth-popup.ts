import "server-only";

/** Shared by the sign-in popups that connect social accounts (Meta, LinkedIn). */

/** The address the browser used, so the callback lands on the same host (localhost, a tunnel or the real domain). */
export function requestOrigin(request: Request) {
    const url = new URL(request.url);
    const host = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
    const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
    return host ? `${proto || url.protocol.replace(":", "")}://${host}` : url.origin;
}

/** Only same-site paths, so the redirect cannot be pointed at another website. */
export const safeReturnPath = (value: string | null | undefined) =>
    value && value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\") ? value : "/workflows";

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/**
 * The page shown at the end of a sign-in. In the popup it hands the result to the editor and
 * closes; opened as a full page, it goes back to where the user was.
 */
export function popupResultPage({ origin, ok, title, message, payload, returnTo, param, status = 200 }: {
    origin: string;
    ok: boolean;
    title: string;
    message: string;
    /** What the editor window receives. */
    payload: object;
    returnTo: string;
    /** The query parameter set on the way back, when there is no popup to close. */
    param: string;
    status?: number;
}) {
    const data = JSON.stringify(payload).replace(/</g, "\\u003c");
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
    var result = ${data};
    if (window.opener && !window.opener.closed) {
      window.opener.postMessage(result, ${target});
      setTimeout(function () { window.close(); }, ${ok ? 300 : 2500});
    } else {
      var back = ${back};
      var url = new URL(back, window.location.origin);
      url.searchParams.set("${param}", result.ok ? "connected" : "failed");
      setTimeout(function () { window.location.replace(url.toString()); }, ${ok ? 600 : 4000});
    }
  })();
</script>
</body>
</html>`;
    return new Response(html, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
