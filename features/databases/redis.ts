/**
 * What can be known about a Redis connection URL without connecting: its parts, and a version with the password left out.
 * Shared by the credential form (in the browser), the credentials router and the Redis step (on the server).
 * Written up in documentation/SUPABASE_AND_REDIS_NODES.md.
 */

export const REDIS_URL_EXAMPLE = "rediss://default:password@your-host.upstash.io:6379";

export type RedisTarget = {
    /** rediss:// asks for an encrypted connection. */
    tls: boolean;
    /** Without the brackets of an IPv6 address. */
    host: string;
    port: number;
    /** Empty means the default user. */
    username: string;
    password: string;
    /** The numbered database, 0 unless the URL ends in /3. */
    db: number;
};

export type RedisUrl = { ok: true; target: RedisTarget } | { ok: false; message: string };

/** Names that only mean something inside a network: they can never be a database on the internet. */
const INTERNAL_SUFFIXES = [".localhost", ".local", ".internal", ".intranet", ".lan", ".home", ".corp", ".home.arpa"];
const HOSTNAME = /^(?=.{1,253}$)[a-z0-9_](?:[a-z0-9_-]*[a-z0-9_])?(?:\.[a-z0-9_](?:[a-z0-9_-]*[a-z0-9_])?)*$/;
const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const MAX_DATABASE = 255;

const privateIpv4 = (parts: number[]) => {
    const [a, b] = parts;
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
        || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
};

const readPart = (text: string) => {
    try {
        return decodeURIComponent(text);
    } catch {
        // A "%" that is not part of an escape: the text as typed.
        return text;
    }
};

/**
 * Reads a connection URL: redis://[user:password@]host[:port][/database], or rediss:// for an encrypted connection.
 * This only judges the shape and the name. Whether the address is on the public internet is checked again, address by
 * address, when the connection is made (features/databases/server/redis.ts).
 */
export function parseRedisUrl(text: string): RedisUrl {
    const raw = text.trim();
    if (!raw) return { ok: false, message: `Paste the connection URL, like ${REDIS_URL_EXAMPLE}` };
    if (/\s/.test(raw)) return { ok: false, message: "Remove the spaces: paste just the connection URL." };
    const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(raw)?.[1]?.toLowerCase();
    if (scheme === "http" || scheme === "https") {
        return { ok: false, message: "That is a web address. A Redis connection URL starts with redis:// or rediss:// (rediss with two s is the encrypted one)." };
    }
    if (scheme !== "redis" && scheme !== "rediss") {
        return { ok: false, message: `A Redis connection URL starts with redis:// or rediss://, like ${REDIS_URL_EXAMPLE}` };
    }

    let url: URL;
    try {
        url = new URL(raw);
    } catch {
        return { ok: false, message: `That does not read as a connection URL. It looks like ${REDIS_URL_EXAMPLE}. A password with symbols such as @ or / has to be written percent-encoded (@ is %40).` };
    }

    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
    if (!host) return { ok: false, message: `The URL has no host in it. It looks like ${REDIS_URL_EXAMPLE}` };

    const isAddress = host.includes(":") || IPV4.test(host);
    const ipv4 = IPV4.exec(host)?.slice(1).map(Number);
    if (ipv4 && ipv4.some((part) => part > 255)) return { ok: false, message: `${host} is not a valid address.` };
    if (!isAddress && !HOSTNAME.test(host)) return { ok: false, message: `${host} is not a valid host name. Use it as your provider shows it.` };
    const internal = host === "localhost" || (!isAddress && !host.includes(".")) || INTERNAL_SUFFIXES.some((end) => host.endsWith(end)) || (ipv4 ? privateIpv4(ipv4) : false);
    if (internal) {
        return { ok: false, message: `${host} is on your own computer or network. Clock Work runs on the internet, so it can only reach a database that is on the internet too.` };
    }

    const port = url.port ? Number(url.port) : 6379;
    if (!Number.isInteger(port) || port < 1 || port > 65535) return { ok: false, message: `${url.port} is not a valid port.` };

    const database = url.pathname.replace(/^\/+/, "");
    let db = 0;
    if (database) {
        if (!/^\d{1,3}$/.test(database) || Number(database) > MAX_DATABASE) {
            return { ok: false, message: `After the host, a database number can follow, like /0. Yours has "${database.slice(0, 20)}".` };
        }
        db = Number(database);
    }

    const username = readPart(url.username);
    const password = readPart(url.password);
    // A line break in a password could be used to add commands of its own to what is sent to the server.
    if (/[\u0000-\u001f\u007f]/.test(username + password) || username.length > 256 || password.length > 1024) {
        return { ok: false, message: "The user name or password has a character that can't be used here. Copy the connection URL again from your provider." };
    }

    return { ok: true, target: { tls: scheme === "rediss", host, port, username, password, db } };
}

/** The address without the user and password: enough to recognise the database, never enough to use it. */
export const maskRedisUrl = (target: RedisTarget) =>
    `${target.tls ? "rediss" : "redis"}://${target.host.includes(":") ? `[${target.host}]` : target.host}:${target.port}${target.db ? `/${target.db}` : ""}`;
