/**
 * The way out of the live browser. Everything it loads goes through this small proxy on this computer, which only
 * lets it reach the public internet: not this computer itself, and nothing on the network it is in (a router's page,
 * a printer, a shared disk). It looks at the address a name leads to, so a name that points there is refused too.
 */
import { lookup, type LookupAddress } from "node:dns";
import { createServer, request as httpRequest, type IncomingMessage, type ServerResponse } from "node:http";
import { BlockList, connect, isIP, type AddressInfo, type LookupFunction, type Socket } from "node:net";
import type { Duplex } from "node:stream";

const inside = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.168.0.0", 16], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) inside.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [["::", 127], ["fc00::", 7], ["fe80::", 10], ["fec0::", 10], ["ff00::", 8]] as const) inside.addSubnet(net, bits, "ipv6");

/** An IPv4 address that is written inside an IPv6 one, which leads to the same place. */
function innerAddress(address: string) {
  let full: string;
  try {
    // Writes it the shortest way, without a dotted part.
    full = new URL(`http://[${address}]`).hostname.slice(1, -1);
  } catch {
    return undefined;
  }
  const parts = full.match(/^(?:::ffff:|64:ff9b::)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (!parts) return undefined;
  const [high, low] = parts.slice(1).map((part) => parseInt(part, 16));
  return [high >> 8, high & 255, low >> 8, low & 255].join(".");
}

/** Whether an address is out on the public internet. */
export function isPublic(address: string): boolean {
  const plain = address.replace(/^\[|\]$/g, "").replace(/%.*$/, "");
  const family = isIP(plain);
  if (family === 4) return !inside.check(plain, "ipv4");
  if (family !== 6) return false;
  const inner = innerAddress(plain);
  return inner ? isPublic(inner) : !inside.check(plain, "ipv6");
}

export type Resolve = (host: string) => Promise<LookupAddress[]>;
const resolveName: Resolve = (host) => new Promise((resolve, reject) => {
  lookup(host, { all: true, verbatim: true }, (error, found) => error ? reject(error) : resolve(found));
});

class Blocked extends Error {}

export type GuardOptions = {
  /** For tests, which have no internet. */
  resolve?: Resolve;
  allowed?: (address: string) => boolean;
};

export async function startGuard({ resolve = resolveName, allowed = isPublic }: GuardOptions = {}) {
  /** Hosts that were refused ("inside") or not found ("nowhere"), to tell the person why a page didn't open. */
  const missed = new Map<string, "inside" | "nowhere">();
  const miss = (host: string, why: "inside" | "nowhere") => {
    if (missed.size > 500) missed.clear();
    missed.set(host, why);
  };
  /** The addresses a host leads to. One private address among them is enough to refuse it. */
  async function addressesOf(host: string) {
    const plain = host.replace(/^\[|\]$/g, "");
    const family = isIP(plain);
    // This computer, whatever its settings say that the name leads to.
    if (/(?:^|\.)localhost\.?$/i.test(plain)) {
      miss(plain, "inside");
      throw new Blocked(host);
    }
    const found = family ? [{ address: plain, family }] : await resolve(plain).catch((error) => {
      miss(plain, "nowhere");
      throw error;
    });
    if (!found.length || !found.every(({ address }) => allowed(address))) {
      miss(plain, "inside");
      throw new Blocked(host);
    }
    missed.delete(plain);
    return found;
  }
  /** Hands out what was checked just before, so the name can't lead elsewhere by the time it is used. */
  const only = (found: LookupAddress[]): LookupFunction => (_host, options, done) => {
    if (options.all) done(null, found);
    else done(null, found[0].address, found[0].family);
  };

  const open = new Set<Duplex>();
  const track = (socket: Duplex) => {
    open.add(socket);
    socket.on("close", () => open.delete(socket));
    socket.on("error", () => socket.destroy());
  };

  /** Plain http, which the browser asks for with the whole address. */
  async function pass(request: IncomingMessage, response: ServerResponse) {
    try {
      const url = new URL(request.url ?? "");
      if (url.protocol !== "http:") throw new Blocked(url.protocol);
      const found = await addressesOf(url.hostname);
      const headers = { ...request.headers };
      delete headers["proxy-connection"];
      delete headers["proxy-authorization"];
      const onward = httpRequest(url, { method: request.method, headers, lookup: only(found), agent: false }, (answer) => {
        response.writeHead(answer.statusCode ?? 502, answer.rawHeaders);
        answer.pipe(response);
      });
      onward.on("error", () => response.destroy());
      response.on("close", () => onward.destroy());
      request.pipe(onward);
    } catch {
      // Cut off without an answer: any answer would tell a page's script that there is something here.
      response.destroy();
    }
  }

  const server = createServer((request, response) => void pass(request, response));
  server.on("connection", track);
  // Everything else, https first of all: a tunnel, whose content stays between the browser and the site.
  server.on("connect", async (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    const refuse = (status: number) => socket.writable && socket.end(`HTTP/1.1 ${status} Refused\r\nConnection: close\r\n\r\n`);
    try {
      const target = new URL(`http://${request.url}`);
      const port = Number(request.url?.match(/:(\d+)$/)?.[1]);
      if (!port) throw new Blocked(String(request.url));
      const found = await addressesOf(target.hostname);
      if (socket.destroyed) return;
      const onward: Socket = connect({ host: target.hostname.replace(/^\[|\]$/g, ""), port, lookup: only(found), autoSelectFamily: true });
      track(onward);
      let through = false;
      onward.on("connect", () => {
        through = true;
        onward.setNoDelay(true);
        socket.write("HTTP/1.1 200 Connection established\r\n\r\n");
        if (head.length) onward.write(head);
        onward.pipe(socket);
        socket.pipe(onward);
      });
      onward.on("close", () => through ? socket.destroy() : refuse(502));
      socket.on("close", () => onward.destroy());
    } catch (error) {
      refuse(error instanceof Blocked ? 403 : 502);
    }
  });
  await new Promise<void>((done, failed) => {
    server.once("error", failed);
    server.listen(0, "127.0.0.1", done);
  });
  return {
    reached: (host: string) => missed.get(host.replace(/^\[|\]$/g, "")),
    address: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close() {
      server.close();
      for (const socket of open) socket.destroy();
    },
  };
}
export type Guard = Awaited<ReturnType<typeof startGuard>>;
