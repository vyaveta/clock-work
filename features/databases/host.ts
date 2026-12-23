/**
 * Whether a database's host is one that Clock Work could reach: a name or an address on the public internet. Shared by
 * the Redis and the Postgres connection URLs. This only judges the name; every address behind it is checked again when
 * the connection is made (features/databases/server/lookup.ts).
 */

/** Names that only mean something inside a network: they can never be a database on the internet. */
const INTERNAL_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".intranet",
  ".lan",
  ".home",
  ".corp",
  ".home.arpa",
]
const HOSTNAME =
  /^(?=.{1,253}$)[a-z0-9_](?:[a-z0-9_-]*[a-z0-9_])?(?:\.[a-z0-9_](?:[a-z0-9_-]*[a-z0-9_])?)*$/
const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/

const privateIpv4 = ([a, b]: number[]) =>
  a === 0 ||
  a === 10 ||
  a === 127 ||
  a >= 224 ||
  (a === 169 && b === 254) ||
  (a === 172 && b >= 16 && b <= 31) ||
  (a === 192 && b === 168) ||
  (a === 100 && b >= 64 && b <= 127)

/** Lower case, without the brackets of an IPv6 address or a dot at the end. */
export const tidyHost = (host: string) =>
  host
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "")

/** Why a tidied host can't be used, in words for the person who pasted it. Null when it can. */
export function hostProblem(host: string): string | null {
  const isAddress = host.includes(":") || IPV4.test(host)
  const ipv4 = IPV4.exec(host)?.slice(1).map(Number)
  if (ipv4?.some((part) => part > 255)) return `${host} is not a valid address.`
  if (!isAddress && !HOSTNAME.test(host))
    return `${host} is not a valid host name. Use it as your provider shows it.`
  const internal =
    host === "localhost" ||
    (!isAddress && !host.includes(".")) ||
    INTERNAL_SUFFIXES.some((end) => host.endsWith(end)) ||
    (ipv4 ? privateIpv4(ipv4) : false)
  return internal
    ? `${host} is on your own computer or network. Clock Work runs on the internet, so it can only reach a database that is on the internet too.`
    : null
}

/** A part of a URL with its percent escapes read. One with a "%" that isn't an escape stays as it was typed. */
export function readPart(text: string) {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}
