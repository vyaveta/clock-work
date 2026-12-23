import "server-only"
import dns from "node:dns"
import net from "node:net"
import { isPublicAddress } from "@/lib/safe-fetch"

export type Lookup =
  | { ok: true; addresses: string[] }
  /** "address": it is on a private network, and never allowed. "connect": it could not be found. */
  | { ok: false; kind: "address" | "connect"; message: string }

/**
 * Every address a database's host name has, IPv4 first. Refused unless all of them are on the public internet, so a
 * name people type can't point this server at its own network. Connect to an address from here and not to the name:
 * the answer can't change in between.
 */
export async function publicAddressesOf(
  host: string,
  allow: (address: string) => boolean = isPublicAddress
): Promise<Lookup> {
  let addresses: string[]
  if (net.isIP(host)) {
    addresses = [host]
  } else {
    try {
      const found = await dns.promises.lookup(host, { all: true })
      addresses = found
        .sort((a, b) => a.family - b.family)
        .map((entry) => entry.address)
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      return {
        ok: false,
        kind: "connect",
        message:
          code === "ENOTFOUND" || code === "ENODATA"
            ? `Could not find ${host}. Check the host in the connection URL.`
            : `Could not look up ${host} right now.`,
      }
    }
  }
  const blocked = addresses.find((address) => !allow(address))
  if (blocked || !addresses.length)
    return {
      ok: false,
      kind: "address",
      message: `${host} points to a private or internal address${blocked ? ` (${blocked})` : ""}. Clock Work can only reach databases on the public internet.`,
    }
  return { ok: true, addresses }
}
