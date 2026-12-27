/** Talks to Clock Work: every request carries this computer's own key, and goes to the one address it is for. */
import { CONTRACT, CONTRACT_HEADER } from "@/features/computers/protocol";

/** Clock Work answered, and the answer is no: asking again won't change it. */
export class Refused extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "Refused";
  }
}

/** What went wrong, in one line. "fetch failed" says nothing by itself; what is behind it does. */
export function reasonOf(error: unknown) {
  if (!(error instanceof Error)) return String(error);
  const cause = error.cause as { message?: string; code?: string } | undefined;
  return (cause?.message || cause?.code || error.message).split("\n")[0];
}

export type Call = <T>(action: "link" | "next" | "socket" | "finish" | "viewer" | "stop" | "unlink", body: object) => Promise<T>;

const passes = new Set([404, 408, 425, 429]);

export const createCall = (app: string, key?: string): Call => async <T>(action: string, body: object) => {
  const response = await fetch(new URL(`/api/computer/${action}`, app), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      [CONTRACT_HEADER]: String(CONTRACT),
      ...(key ? { authorization: `Bearer ${key}` } : {}),
    },
    body: JSON.stringify(body),
    // Never followed, so the key can't end up anywhere else.
    redirect: "manual",
    signal: AbortSignal.timeout(30_000),
  });
  const said = await response.json().catch(() => null) as (T & { error?: string }) | null;
  if (response.ok && said) return said;
  if (response.status >= 300 && response.status < 400) {
    throw new Refused(`${app} sends visitors on to another address. Use the one you see in your browser when Clock Work is open.`, response.status);
  }
  const message = said?.error ?? `HTTP ${response.status}`;
  // A site that is busy, or being updated, is worth another try.
  if (response.status < 400 || response.status >= 500 || passes.has(response.status) || !said?.error) throw new Error(message);
  throw new Refused(message, response.status);
};

/** The address of the app as it is saved: https, or this computer itself while developing. */
export function readAddress(typed: string) {
  let url: URL;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(typed) ? typed : `https://${typed}`);
  } catch {
    throw new Error(`"${typed}" is not a web address.`);
  }
  const here = /^(?:localhost|127\.0\.0\.1|\[::1\])$/i.test(url.hostname);
  if (url.protocol !== "https:" && !(here && url.protocol === "http:")) throw new Error(`${typed} has to start with https://, so nobody on the way can read what is sent.`);
  return url.origin;
}
