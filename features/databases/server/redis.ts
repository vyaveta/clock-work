import "server-only";
import dns from "node:dns";
import net from "node:net";
import tls from "node:tls";
import { isPublicAddress } from "@/lib/safe-fetch";
import { parseRedisUrl, type RedisTarget } from "../redis";

/**
 * A small Redis client for the Redis step: one connection per run, a few commands, then it closes. It speaks RESP2,
 * the protocol every Redis (and Valkey, KeyDB and Upstash) understands, so no library is needed.
 *
 * The connection URL is typed by users, so a connection is made like this (see documentation/SUPABASE_AND_REDIS_NODES.md):
 * - The host name is looked up here and every address it has must be on the public internet: a name cannot point
 *   this server at its own network. The address that was checked is the one connected to, so the answer cannot change in between.
 * - The first thing sent is a fixed PING. Nothing a user wrote is sent until the peer has answered like a Redis server,
 *   so an address that is not a Redis (a mail server, a web server) never receives anything from this step.
 * - Time, and the size of an answer, are capped, because the other end is not trusted either.
 */

export type RedisFailure = "address" | "connect" | "auth" | "command" | "timeout" | "protocol" | "too-big";

export class RedisError extends Error {
    constructor(
        message: string,
        readonly kind: RedisFailure,
        /** The command may have been carried out even though no answer came back: sending it again could do it twice. */
        readonly maybeApplied = false,
    ) {
        super(message);
        this.name = "RedisError";
    }
}

/** What the server answered with: text, a number, nothing, or a list of these. An error answer is its own kind of value. */
export type RedisReply = string | number | null | RedisServerError | RedisReply[];

export class RedisServerError {
    constructor(readonly message: string) {}
}

const CONNECT_WITHIN_MS = 8_000;
const ANSWER_WITHIN_MS = 15_000;
/** An answer bigger than this is not held in memory. */
export const MAX_ANSWER_BYTES = 8 * 1024 * 1024;
const MAX_ARRAY_LENGTH = 200_000;
const MAX_DEPTH = 6;
const MAX_LINE_BYTES = 64 * 1024;
const MAX_ADDRESSES = 3;

/* ---------- The protocol ---------- */

/** One command as RESP: an array of bulk strings. Every part is text, so it is counted in bytes, not characters. */
export function encodeCommand(args: (string | number)[]): Buffer {
    const parts: Buffer[] = [Buffer.from(`*${args.length}\r\n`)];
    for (const arg of args) {
        const bytes = Buffer.from(String(arg), "utf8");
        parts.push(Buffer.from(`$${bytes.length}\r\n`), bytes, Buffer.from("\r\n"));
    }
    return Buffer.concat(parts);
}

const protocol = (message: string) => new RedisError(`The server's answer is not a Redis answer (${message}). Check the host and port: it may not be a Redis server.`, "protocol");

type Parsed = { value: RedisReply; next: number };

/** Reads one answer from `buffer` at `at`. Returns null when more of it has yet to arrive. Throws RedisError for what is not RESP. */
export function readReply(buffer: Buffer, at = 0, depth = 0): Parsed | null {
    if (at >= buffer.length) return null;
    if (depth > MAX_DEPTH) throw protocol("nested too deeply");
    const type = buffer[at];
    const end = buffer.indexOf("\r\n", at + 1);
    if (end === -1) {
        if (buffer.length - at > MAX_LINE_BYTES) throw protocol("a line that never ends");
        // The first byte has to be one of the reply types, even before the line is complete.
        if (![0x2b, 0x2d, 0x3a, 0x24, 0x2a].includes(type)) throw protocol(`it starts with "${String.fromCharCode(type).replace(/[^\x20-\x7e]/g, "?")}"`);
        return null;
    }
    const line = buffer.toString("utf8", at + 1, end);
    const next = end + 2;
    switch (type) {
        case 0x2b: // +
            return { value: line, next };
        case 0x2d: // -
            return { value: new RedisServerError(line), next };
        case 0x3a: { // :
            if (!/^-?\d{1,20}$/.test(line)) throw protocol("a number that is not a number");
            const number = Number(line);
            return { value: Number.isSafeInteger(number) ? number : line, next };
        }
        case 0x24: { // $
            if (!/^-?\d{1,10}$/.test(line)) throw protocol("a length that is not a number");
            const length = Number(line);
            if (length === -1) return { value: null, next };
            if (length < 0 || length > MAX_ANSWER_BYTES) throw new RedisError(`The answer is larger than ${MAX_ANSWER_BYTES / 1024 / 1024} MB.`, "too-big");
            if (buffer.length < next + length + 2) return null;
            if (buffer[next + length] !== 0x0d || buffer[next + length + 1] !== 0x0a) throw protocol("a value that is not closed");
            return { value: buffer.toString("utf8", next, next + length), next: next + length + 2 };
        }
        case 0x2a: { // *
            if (!/^-?\d{1,10}$/.test(line)) throw protocol("a count that is not a number");
            const length = Number(line);
            if (length === -1) return { value: null, next };
            if (length < 0 || length > MAX_ARRAY_LENGTH) throw new RedisError("The answer has too many parts.", "too-big");
            const items: RedisReply[] = [];
            let cursor = next;
            for (let index = 0; index < length; index++) {
                const item = readReply(buffer, cursor, depth + 1);
                if (!item) return null;
                items.push(item.value);
                cursor = item.next;
            }
            return { value: items, next: cursor };
        }
        default:
            throw protocol(`it starts with "${String.fromCharCode(type).replace(/[^\x20-\x7e]/g, "?")}"`);
    }
}

/** What an error answer means, in words for the person who built the workflow. */
export function describeServerError(message: string): string {
    const code = message.split(" ")[0].toUpperCase();
    if (code === "WRONGTYPE") return "The key holds a different kind of value than this action works with (for example text where a list is needed).";
    if (code === "NOAUTH") return "This Redis needs a password. Add it to the connection URL under Credentials: rediss://default:password@host:6379";
    if (code === "WRONGPASS" || /invalid password|invalid username-password/i.test(message)) return "Redis did not accept the user name or password in the connection URL.";
    if (code === "NOPERM") return "The Redis user is not allowed to run this command. Use a user that may, or the default user.";
    if (code === "READONLY") return "This Redis is read-only (a replica), so it cannot change anything. Use the address of the primary.";
    if (code === "OOM") return "Redis is out of memory, so it cannot save this. Free some space, or choose a larger plan.";
    if (code === "LOADING") return "Redis is still starting up. Try again in a moment.";
    if (/not an integer|out of range/i.test(message)) return "The value is not a whole number, or is too large for a counter.";
    if (/value is not a valid float/i.test(message)) return "The value is not a number.";
    return `Redis said: ${message.replace(/\s+/g, " ").slice(0, 200)}`;
}

/* ---------- The connection ---------- */

type Waiter = { resolve: (reply: RedisReply) => void; reject: (error: RedisError) => void; timer: NodeJS.Timeout };

export type OpenOptions = {
    /** Tests only: accept an address that is not public, for a fake server on this computer. Never set by a step. */
    allowAddress?: (address: string) => boolean;
    /** Tests only: trust a self-signed certificate. */
    tls?: tls.ConnectionOptions;
    connectTimeoutMs?: number;
    answerTimeoutMs?: number;
};

/** One open connection. Commands are answered in order. */
export class RedisSession {
    private buffer: Buffer = Buffer.alloc(0);
    private waiting: Waiter[] = [];
    private failure: RedisError | null = null;
    /** How many commands of the step (not the PING, sign-in and database choice before them) have been sent. */
    private sent = 0;

    constructor(private readonly socket: net.Socket, private readonly answerTimeoutMs: number, readonly target: RedisTarget) {
        socket.on("data", (chunk: Buffer) => this.onData(chunk));
        socket.on("error", (error) => this.fail(networkError(error, target, this.sent > 0)));
        socket.on("close", () => this.fail(new RedisError(`${target.host} closed the connection${target.tls ? "" : ". If it needs an encrypted connection, use a URL that starts with rediss://"}.`, "connect", this.sent > 0)));
    }

    private onData(chunk: Buffer) {
        if (this.failure) return;
        this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;
        try {
            for (;;) {
                const parsed = this.buffer.length ? readReply(this.buffer) : null;
                if (!parsed) break;
                const waiter = this.waiting.shift();
                // An answer nobody asked for: whoever is on the other end is not a Redis server.
                if (!waiter) throw protocol("it spoke without being asked");
                this.buffer = this.buffer.subarray(parsed.next);
                clearTimeout(waiter.timer);
                waiter.resolve(parsed.value);
            }
            if (this.buffer.length > MAX_ANSWER_BYTES) throw new RedisError(`The answer is larger than ${MAX_ANSWER_BYTES / 1024 / 1024} MB.`, "too-big");
        } catch (error) {
            this.fail(error instanceof RedisError ? error : protocol("unreadable"));
        }
    }

    /** Ends the connection with an error; everything still waiting for an answer gets it. */
    private fail(error: RedisError) {
        if (this.failure) return;
        this.failure = error;
        for (const waiter of this.waiting.splice(0)) {
            clearTimeout(waiter.timer);
            waiter.reject(error);
        }
        this.socket.destroy();
    }

    /** Sends a command and waits for its answer. An error answer comes back as a RedisServerError value. */
    raw(args: (string | number)[]): Promise<RedisReply> {
        if (this.failure) return Promise.reject(this.failure);
        return new Promise<RedisReply>((resolve, reject) => {
            const timer = setTimeout(
                () => this.fail(new RedisError(`${this.target.host} did not answer within ${Math.round(this.answerTimeoutMs / 1000)} seconds.`, "timeout", this.sent > 0)),
                this.answerTimeoutMs,
            );
            this.waiting.push({ resolve, reject, timer });
            this.socket.write(encodeCommand(args), (error) => {
                if (error) this.fail(networkError(error, this.target, this.sent > 0));
            });
        });
    }

    /** Sends a command; an error answer throws, in words for the person who built the workflow. */
    async command(args: (string | number)[]): Promise<Exclude<RedisReply, RedisServerError>> {
        this.sent += 1;
        const reply = await this.raw(args);
        if (reply instanceof RedisServerError) throw new RedisError(describeServerError(reply.message), reply.message.startsWith("NOAUTH") || reply.message.startsWith("WRONGPASS") ? "auth" : "command");
        return reply;
    }

    close() {
        if (!this.failure) this.failure = new RedisError("The connection was closed.", "connect");
        this.socket.destroy();
    }
}

function networkError(error: Error, target: RedisTarget, sent: boolean): RedisError {
    const code = (error as NodeJS.ErrnoException).code ?? "";
    const where = `${target.host}:${target.port}`;
    if (code === "ECONNREFUSED") return new RedisError(`${where} refused the connection. Check the host and port.`, "connect");
    if (code === "ETIMEDOUT") return new RedisError(`${where} did not answer. Check the host and port, and that the database accepts connections from the internet.`, "connect", sent);
    if (code === "ECONNRESET" || code === "EPIPE") return new RedisError(`${where} closed the connection.${target.tls ? "" : " If it needs an encrypted connection, use a URL that starts with rediss://"}`, "connect", sent);
    if (/CERT|SELF_SIGNED|ALTNAME/i.test(code)) return new RedisError(`${target.host} has a security certificate that can't be trusted (${code.toLowerCase().replace(/_/g, " ")}).`, "connect");
    if (/WRONG_VERSION_NUMBER|PACKET_LENGTH|SSL/i.test(code) || /wrong version number|ssl/i.test(error.message)) {
        return new RedisError(`${where} does not speak an encrypted connection. Use a URL that starts with redis:// instead of rediss://.`, "connect");
    }
    return new RedisError(`Could not connect to ${where}: ${error.message}`, "connect", sent);
}

/** Every address a host name has, IPv4 first. Throws unless all of them are on the public internet. */
async function addressesOf(target: RedisTarget, allow: (address: string) => boolean): Promise<string[]> {
    let addresses: string[];
    if (net.isIP(target.host)) {
        addresses = [target.host];
    } else {
        try {
            const found = await dns.promises.lookup(target.host, { all: true });
            addresses = found.sort((a, b) => a.family - b.family).map((entry) => entry.address);
        } catch (error) {
            const code = (error as NodeJS.ErrnoException).code;
            throw code === "ENOTFOUND" || code === "ENODATA"
                ? new RedisError(`Could not find ${target.host}. Check the host in the connection URL.`, "connect")
                : new RedisError(`Could not look up ${target.host} right now.`, "connect");
        }
    }
    const blocked = addresses.find((address) => !allow(address));
    if (blocked || !addresses.length) {
        throw new RedisError(`${target.host} points to a private or internal address${blocked ? ` (${blocked})` : ""}. Clock Work can only reach databases on the public internet.`, "address");
    }
    return addresses;
}

function connectTo(address: string, target: RedisTarget, options: OpenOptions): Promise<net.Socket> {
    return new Promise((resolve, reject) => {
        const socket = target.tls
            ? tls.connect({ host: address, port: target.port, servername: net.isIP(target.host) ? undefined : target.host, ...options.tls })
            : net.connect({ host: address, port: target.port });
        const wait = options.connectTimeoutMs ?? CONNECT_WITHIN_MS;
        const timer = setTimeout(() => {
            socket.destroy();
            reject(new RedisError(`${target.host}:${target.port} did not answer within ${Math.round(wait / 1000)} seconds. Check the host and port, and that the database accepts connections from the internet.`, "connect"));
        }, wait);
        const onError = (error: Error) => {
            clearTimeout(timer);
            socket.destroy();
            reject(networkError(error, target, false));
        };
        socket.on("error", onError);
        socket.once(target.tls ? "secureConnect" : "connect", () => {
            clearTimeout(timer);
            // The session listens for errors from here on. Until it does, an error must not go unhandled.
            socket.off("error", onError);
            socket.on("error", () => undefined);
            socket.setNoDelay(true);
            resolve(socket);
        });
    });
}

/**
 * Connects, makes sure a Redis server is there, signs in and picks the database. Throws RedisError.
 * Close the session when done, or use withRedis.
 */
export async function openRedis(target: RedisTarget, options: OpenOptions = {}): Promise<RedisSession> {
    const allow = options.allowAddress ?? isPublicAddress;
    const addresses = (await addressesOf(target, allow)).slice(0, MAX_ADDRESSES);

    let socket: net.Socket | undefined;
    let lastError: RedisError | undefined;
    for (const address of addresses) {
        try {
            socket = await connectTo(address, target, options);
            break;
        } catch (error) {
            lastError = error instanceof RedisError ? error : networkError(error as Error, target, false);
        }
    }
    if (!socket) throw lastError ?? new RedisError(`Could not connect to ${target.host}:${target.port}.`, "connect");

    const session = new RedisSession(socket, options.answerTimeoutMs ?? ANSWER_WITHIN_MS, target);
    try {
        // Fixed text first: nothing a user wrote goes to a peer that has not answered like Redis.
        const hello = await session.raw(["PING"]);
        if (!(hello instanceof RedisServerError) && hello !== "PONG") throw protocol("it did not answer PING");

        if (target.password || target.username) {
            const signedIn = await session.raw(target.username ? ["AUTH", target.username, target.password] : ["AUTH", target.password]);
            if (signedIn instanceof RedisServerError) {
                // A server with no password set refuses AUTH: that is not a wrong password, and the URL works without one.
                if (/without any password configured|no password is set/i.test(signedIn.message) && !target.username) {
                    throw new RedisError("This Redis has no password, but the connection URL has one. Take the password out of the URL.", "auth");
                }
                throw new RedisError(describeServerError(signedIn.message).startsWith("Redis said") ? `Redis did not accept the sign-in: ${signedIn.message.slice(0, 160)}` : describeServerError(signedIn.message), "auth");
            }
        } else if (hello instanceof RedisServerError && /^NOAUTH/i.test(hello.message)) {
            throw new RedisError(describeServerError(hello.message), "auth");
        }

        if (target.db) {
            const selected = await session.raw(["SELECT", target.db]);
            if (selected instanceof RedisServerError) {
                throw new RedisError(`Database ${target.db} could not be chosen (${selected.message.slice(0, 120)}). Remove the /${target.db} at the end of the URL, or use a database number this Redis has.`, "command");
            }
        }
        return session;
    } catch (error) {
        session.close();
        throw error;
    }
}

/** Opens a connection, runs `work` and always closes it. A URL that is not a Redis connection URL is an error here too. */
export async function withRedis<T>(url: string, work: (session: RedisSession) => Promise<T>, options: OpenOptions = {}): Promise<T> {
    const parsed = parseRedisUrl(url);
    if (!parsed.ok) throw new RedisError(`The saved connection URL can't be used: ${parsed.message}`, "address");
    const session = await openRedis(parsed.target, options);
    try {
        return await work(session);
    } finally {
        session.close();
    }
}

export type RedisCheck = { ok: true } | { ok: false; message: string };

/** Connects and signs in, so a wrong host, port or password is caught when the credential is saved and not on the first run. */
export async function checkRedis(url: string, options: OpenOptions = {}): Promise<RedisCheck> {
    try {
        await withRedis(url, async () => undefined, options);
        return { ok: true };
    } catch (error) {
        return { ok: false, message: error instanceof RedisError ? error.message : "Could not check the connection." };
    }
}
