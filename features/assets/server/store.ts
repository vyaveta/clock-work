import "server-only";
import { Binary, ObjectId, type Collection, type Filter } from "mongodb";
import { instagramFit, instagramVideoFit, readJpegSize } from "../lib/image-info";
import { JPEG, sniffDocument, type AssetKind, type FileFormat } from "../lib/kinds";
import {
    MAX_ASSETS, MAX_CAPTION, MAX_DOCUMENT_BYTES, MAX_IMAGE_BYTES, MAX_NAME, MAX_STORAGE_BYTES, MAX_THUMB_BYTES, megabytes, withCommas,
} from "../lib/limits";
import type { Asset, PickKind, PickMode } from "../types";
import { AssetError, assetsCollection, bytesOf, chunksCollection, toObjectId, type StoredAsset, type StoredChunk, type ThumbType } from "./db";
import { folderName, requireFolder } from "./folders";

export { AssetError };

/**
 * A person's assets: JPEG pictures and documents kept in MongoDB, and short videos kept there in parts, each with a
 * small thumbnail made by the browser. Written up in documentation/ASSETS_AND_APIFY_NODES.md.
 */

type Summary = Omit<StoredAsset, "content" | "thumb" | "thumbType">;

/** Details are listed all the time; the bytes are only read when an asset is shown or sent. */
const WITHOUT_BYTES = { content: 0, thumb: 0, thumbType: 0 } as const;

/** Assets saved before videos, documents and folders existed have no kind, type or folder: they are pictures. */
export const toAsset = (doc: Summary): Asset => {
    const kind = doc.kind ?? "image";
    return {
        id: String(doc._id),
        kind,
        name: doc.name,
        caption: doc.caption,
        folderId: doc.folderId ? String(doc.folderId) : null,
        mimeType: doc.mimeType ?? "image/jpeg",
        width: doc.width ?? null,
        height: doc.height ?? null,
        durationSeconds: doc.durationSeconds ?? null,
        sizeBytes: doc.sizeBytes,
        hasThumb: kind === "image" ? true : Boolean(doc.hasThumb),
        instagram: doc.instagram,
        usedCount: doc.usedCount,
        lastUsedAt: doc.lastUsedAt,
        createdAt: doc.createdAt,
    };
};

/** The kind of thumbnail the bytes are, judged by their first bytes; the browser's word is not taken. */
export function thumbKind(bytes: Uint8Array): ThumbType | null {
    if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
    const text = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
    return bytes.length > 12 && text(0, 4) === "RIFF" && text(8, 12) === "WEBP" ? "image/webp" : null;
}

/** A name for the list: one line, no control characters. */
export const cleanName = (name: string) => name.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_NAME);

export const cleanCaption = (caption: string) => caption.replace(/\r\n/g, "\n").trim();

const gone = () => new AssetError("This asset is no longer in your assets.", 404);

/** What an account holds now: how many files and how many bytes. */
export async function usageOf(userId: string): Promise<{ count: number; bytes: number }> {
    const [totals] = await (await assetsCollection()).aggregate<{ count: number; bytes: number }>([
        { $match: { userId } },
        { $group: { _id: null, count: { $sum: 1 }, bytes: { $sum: "$sizeBytes" } } },
    ]).toArray();
    return { count: totals?.count ?? 0, bytes: totals?.bytes ?? 0 };
}

/** Says why a file of this size does not fit, or returns when it does. */
export function ensureRoom(used: { count: number; bytes: number }, addBytes: number) {
    if (used.count >= MAX_ASSETS) throw new AssetError(`Your assets are full: they hold up to ${MAX_ASSETS} files. Delete some to add more.`, 409);
    if (used.bytes + addBytes > MAX_STORAGE_BYTES) {
        const left = Math.max(0, MAX_STORAGE_BYTES - used.bytes);
        throw new AssetError(`There is not enough room: this file is ${megabytes(addBytes)} and ${megabytes(left)} is left of your ${megabytes(MAX_STORAGE_BYTES)}. Delete some files to make room.`, 409);
    }
}

/** Newest first, the way the page shows them. */
export async function listAssets(userId: string): Promise<Asset[]> {
    const docs = await (await assetsCollection()).find<Summary>({ userId }, { projection: WITHOUT_BYTES }).sort({ createdAt: -1 }).limit(MAX_ASSETS * 2).toArray();
    return docs.map(toAsset);
}

export type NewFile = {
    /** Only pictures and documents are added in one piece. A video is added in parts (see uploads.ts). */
    kind: "image" | "document";
    name: string;
    caption?: string;
    folderId?: string | null;
    /** The file's own name, which a Word file is told apart by. */
    fileName: string;
    content: Uint8Array;
    thumb?: Uint8Array | null;
};

/** Adds a picture or a document to a person's assets, after checking what the browser sent: it is not taken on trust. */
export async function addFile(userId: string, input: NewFile): Promise<Asset> {
    const sizeBytes = input.content.byteLength;
    if (sizeBytes === 0) throw new AssetError("The file is empty.");

    let format: FileFormat;
    let width: number | null = null;
    let height: number | null = null;
    let instagram = false;
    if (input.kind === "image") {
        if (sizeBytes > MAX_IMAGE_BYTES) throw new AssetError(`The picture is ${megabytes(sizeBytes)}, over the ${megabytes(MAX_IMAGE_BYTES)} limit.`, 413);
        const size = readJpegSize(input.content);
        if (!size) throw new AssetError("That is not a JPEG picture. Pictures are saved as JPEG, the format Instagram takes.", 415);
        if (size.width > 20_000 || size.height > 20_000) throw new AssetError("The picture is too large: one side is over 20,000 pixels.", 413);
        format = JPEG;
        ({ width, height } = size);
        instagram = instagramFit({ ...size, sizeBytes }).ok;
    } else {
        if (sizeBytes > MAX_DOCUMENT_BYTES) throw new AssetError(`The document is ${megabytes(sizeBytes)}, over the ${megabytes(MAX_DOCUMENT_BYTES)} limit.`, 413);
        const found = sniffDocument(input.content, input.fileName);
        if (!found) throw new AssetError("That is not a PDF, a Word file (.doc or .docx) or a plain text file (.txt).", 415);
        format = found;
    }

    const caption = cleanCaption(input.caption ?? "");
    if (caption.length > MAX_CAPTION) throw new AssetError(`A caption can be up to ${withCommas(MAX_CAPTION)} characters.`);
    const name = cleanName(input.name) || (input.kind === "image" ? "Picture" : "Document");
    const folderId = await requireFolder(userId, input.folderId);

    const assets = await assetsCollection();
    ensureRoom(await usageOf(userId), sizeBytes);

    // A thumbnail that is too big or not a picture is dropped: a picture is shown whole instead, a document by its icon.
    const thumbType = input.kind === "image" && input.thumb && input.thumb.byteLength <= MAX_THUMB_BYTES ? thumbKind(input.thumb) : null;
    const doc: StoredAsset = {
        _id: new ObjectId(),
        userId,
        kind: format.kind,
        name,
        caption,
        folderId,
        mimeType: format.mimeType,
        width,
        height,
        durationSeconds: null,
        sizeBytes,
        instagram,
        content: new Binary(input.content),
        ...(thumbType && input.thumb ? { thumb: new Binary(input.thumb), thumbType, hasThumb: true } : {}),
        usedCount: 0,
        lastUsedAt: null,
        createdAt: new Date(),
    };
    await assets.insertOne(doc);
    return toAsset(doc);
}

/** A video that was sent in parts and is complete. Called by uploads.ts, which has checked it. */
export async function insertVideo(doc: StoredAsset) {
    await (await assetsCollection()).insertOne(doc);
    return toAsset(doc);
}

export const videoFits = (mimeType: string, durationSeconds: number) => instagramVideoFit({ mimeType, durationSeconds }).ok;

export type AssetFile = {
    id: string;
    kind: AssetKind;
    name: string;
    mimeType: string;
    size: number;
    /** The bytes from `start` to `end`, both included. A video comes as a stream, part by part. */
    read: (start: number, end: number) => Uint8Array | ReadableStream<Uint8Array>;
};

/** A video's bytes from `start` to `end`, read one part at a time so a whole video is never held in memory. */
function streamParts(assetId: ObjectId, chunkSize: number, start: number, end: number): ReadableStream<Uint8Array> {
    const first = Math.floor(start / chunkSize);
    const last = Math.floor(end / chunkSize);
    let index = first;
    let parts: Collection<StoredChunk> | undefined;
    return new ReadableStream<Uint8Array>({
        async pull(controller) {
            if (index > last) return controller.close();
            parts ??= await chunksCollection();
            const part = await parts.findOne({ assetId, index });
            if (!part) return controller.error(new Error("A part of the video is missing."));
            const bytes = bytesOf(part.data);
            const from = index === first ? start - index * chunkSize : 0;
            const to = index === last ? end - index * chunkSize + 1 : bytes.byteLength;
            controller.enqueue(bytes.subarray(from, to));
            index += 1;
        },
    });
}

/** An asset's file. With `userId` it must be that person's; without, the caller has checked a signed link. */
export async function getAssetFile(id: string, userId?: string): Promise<AssetFile | null> {
    const _id = toObjectId(id);
    if (!_id) return null;
    const doc = await (await assetsCollection()).findOne(userId ? { _id, userId } : { _id }, { projection: { thumb: 0, thumbType: 0 } });
    if (!doc) return null;
    const base = { id: String(doc._id), kind: doc.kind ?? "image", name: doc.name, mimeType: doc.mimeType ?? "image/jpeg" };
    if (doc.content) {
        const bytes = bytesOf(doc.content);
        return { ...base, size: bytes.byteLength, read: (start, end) => bytes.subarray(start, end + 1) };
    }
    if (doc.chunks && doc.chunkSize) {
        const { chunkSize } = doc;
        return { ...base, size: doc.sizeBytes, read: (start, end) => streamParts(_id, chunkSize, start, end) };
    }
    return null;
}

/** The small picture for lists, only for its owner. A picture without one gives its full self; a video or document, nothing. */
export async function getAssetThumb(userId: string, id: string): Promise<{ type: string; content: Uint8Array } | null> {
    const _id = toObjectId(id);
    if (!_id) return null;
    const found = await (await assetsCollection()).findOne({ _id, userId }, { projection: { thumb: 1, thumbType: 1, kind: 1 } });
    if (!found) return null;
    if (found.thumb && found.thumbType) return { type: found.thumbType, content: bytesOf(found.thumb) };
    if ((found.kind ?? "image") !== "image") return null;
    const full = await getAssetFile(id, userId);
    if (!full) return null;
    return { type: full.mimeType, content: full.read(0, full.size - 1) as Uint8Array };
}

export async function updateAsset(userId: string, id: string, changes: { name?: string; caption?: string; folderId?: string | null }): Promise<Asset> {
    const _id = toObjectId(id);
    const set: Partial<Pick<StoredAsset, "name" | "caption" | "folderId">> = {};
    if (changes.name !== undefined) {
        set.name = cleanName(changes.name);
        if (!set.name) throw new AssetError("Give it a name.");
    }
    if (changes.caption !== undefined) {
        set.caption = cleanCaption(changes.caption);
        if (set.caption.length > MAX_CAPTION) throw new AssetError(`A caption can be up to ${withCommas(MAX_CAPTION)} characters.`);
    }
    if (changes.folderId !== undefined) set.folderId = await requireFolder(userId, changes.folderId);
    const updated = _id && Object.keys(set).length
        ? await (await assetsCollection()).findOneAndUpdate({ _id, userId }, { $set: set }, { returnDocument: "after", projection: WITHOUT_BYTES })
        : null;
    if (!updated) throw gone();
    return toAsset(updated as unknown as Summary);
}

/** Puts assets in a folder, or out of any (null). Ids that are not the person's are left alone. */
export async function moveAssets(userId: string, ids: string[], folderId: string | null): Promise<{ moved: number }> {
    const target = await requireFolder(userId, folderId);
    const objectIds = ids.map(toObjectId).filter((id): id is ObjectId => id !== null);
    if (!objectIds.length) return { moved: 0 };
    const result = await (await assetsCollection()).updateMany({ userId, _id: { $in: objectIds } }, { $set: { folderId: target } });
    return { moved: result.matchedCount };
}

/** Marks an asset used or not used yet, as if a workflow had (or had not) picked it. */
export async function setAssetUsed(userId: string, id: string, used: boolean) {
    const _id = toObjectId(id);
    if (!_id) throw gone();
    // Marking an already used asset keeps its count and date.
    const update = used
        ? [{ $set: { usedCount: { $max: ["$usedCount", 1] }, lastUsedAt: { $ifNull: ["$lastUsedAt", new Date()] } } }]
        : { $set: { usedCount: 0, lastUsedAt: null } };
    const result = await (await assetsCollection()).updateOne({ _id, userId }, update);
    if (!result.matchedCount) throw gone();
}

/** Every asset counts as not used yet, so "next unused" starts from the first again. */
export async function resetUsage(userId: string) {
    const result = await (await assetsCollection()).updateMany({ userId, usedCount: { $gt: 0 } }, { $set: { usedCount: 0, lastUsedAt: null } });
    return result.modifiedCount;
}

export type Deleted = { id: string; name: string; kind: AssetKind };

/**
 * Deletes an asset and its bytes. Returns what was deleted, or null when there is no such asset (never was, or
 * already deleted), so doing it twice is harmless. A video's parts go first: if the last step then fails, the asset
 * is still listed and can be deleted again, and nothing is left behind.
 */
export async function deleteAsset(userId: string, id: string): Promise<Deleted | null> {
    const _id = toObjectId(id);
    if (!_id) return null;
    const assets = await assetsCollection();
    const doc = await assets.findOne({ _id, userId }, { projection: { name: 1, kind: 1, chunks: 1 } });
    if (!doc) return null;
    if (doc.chunks) await (await chunksCollection()).deleteMany({ assetId: _id });
    await assets.deleteOne({ _id, userId });
    return { id: String(_id), name: doc.name, kind: doc.kind ?? "image" };
}

export async function removeAsset(userId: string, id: string) {
    if (!(await deleteAsset(userId, id))) throw gone();
}

export type PickOptions = {
    mode: PickMode;
    /** The asset to take, for "specific". */
    assetId?: string;
    /** What to pick from. Does not apply to a chosen asset. */
    kind: PickKind;
    /** Only this folder. Does not apply to a chosen asset. */
    folderId?: string;
    /** Counts the pick as a use. "next" always does, or it would give the same asset every time. */
    markUsed: boolean;
    /** When "next" has used every asset: begin again with the one used longest ago, instead of stopping. */
    startOver: boolean;
    /** Only assets Instagram takes as they are. Does not apply to a chosen asset. */
    instagramOnly: boolean;
};

export type Picked = {
    asset: Asset;
    /** The name of the folder it is in, or an empty string. */
    folder: string;
    /** Assets not used yet that this step could still pick. */
    remaining: number;
    /** All the assets this step could pick from. */
    total: number;
    /** "next" had used every asset and began again. */
    restarted: boolean;
};

const WORDS: Record<PickKind, [one: string, many: string]> = { any: ["asset", "assets"], image: ["picture", "pictures"], video: ["video", "videos"], document: ["document", "documents"] };
const noun = (kind: PickKind, count: number) => WORDS[kind][count === 1 ? 0 : 1];

const instagramRules = (kind: PickKind) =>
    kind === "video" ? "it takes an MP4 or MOV video at least 3 seconds long"
        : kind === "image" ? "it takes a JPEG at least 320 pixels wide, from 4:5 tall to 1.91:1 wide"
            : "it takes a JPEG at least 320 pixels wide, from 4:5 tall to 1.91:1 wide, or an MP4 or MOV video at least 3 seconds long";

/**
 * Picks an asset for a workflow. "next" takes the first one, in the order they were added, that was never used, and
 * does so in one step of the database, so two runs at once never get the same one.
 */
export async function pickAsset(userId: string, options: PickOptions): Promise<Picked> {
    const assets = await assetsCollection();
    const chosen = options.mode === "specific";
    const folder = !chosen && options.folderId ? await requireFolder(userId, options.folderId) : null;
    const where = folder ? ` in the folder “${await folderName(userId, folder)}”` : "";
    const kind: PickKind = chosen ? "any" : options.kind;

    // Everything this step may pick from; Instagram's rules narrow it further.
    const pool: Filter<StoredAsset> = {
        userId,
        ...(!chosen && options.kind !== "any" ? { kind: options.kind } : {}),
        ...(folder ? { folderId: folder } : {}),
    };
    const candidates: Filter<StoredAsset> = options.instagramOnly && !chosen ? { ...pool, instagram: true } : pool;

    const total = await assets.countDocuments(pool);
    if (!total && !chosen) throw new AssetError(`You have no ${noun(kind, 0)}${where} yet. Add some on the Assets page first.`);

    const markUsed = () => ({ $inc: { usedCount: 1 }, $set: { lastUsedAt: new Date() } });
    const claim = (filter: Filter<StoredAsset>, sort: Record<string, 1 | -1>) =>
        assets.findOneAndUpdate(filter, markUsed(), { sort, returnDocument: "after", projection: WITHOUT_BYTES });
    const remainingAfter = () => assets.countDocuments({ ...candidates, usedCount: 0 });
    const noneFit = () => new AssetError(
        `None of your ${total} ${noun(kind, total)}${where} can be posted to Instagram as it is (${instagramRules(kind)}). Add one that fits, or switch off "Only assets Instagram accepts" in this step.`,
    );

    let found: Summary | null = null;
    let restarted = false;

    if (chosen) {
        const _id = toObjectId(options.assetId);
        const filter = { _id: _id ?? new ObjectId(), userId };
        found = (options.markUsed
            ? await assets.findOneAndUpdate(filter, markUsed(), { returnDocument: "after", projection: WITHOUT_BYTES })
            : await assets.findOne(filter, { projection: WITHOUT_BYTES })) as Summary | null;
        if (!found) throw new AssetError("The asset chosen in this step is no longer in your assets. Choose another one in the step's settings.");
    } else if (options.mode === "random") {
        const [sampled] = await assets.aggregate<Summary>([{ $match: candidates }, { $sample: { size: 1 } }, { $project: WITHOUT_BYTES }]).toArray();
        if (!sampled) throw noneFit();
        found = options.markUsed
            ? (await assets.findOneAndUpdate({ _id: sampled._id, userId }, markUsed(), { returnDocument: "after", projection: WITHOUT_BYTES })) as Summary | null
            : sampled;
        if (!found) throw new AssetError("The asset was deleted while it was being picked. Run the workflow again.");
    } else {
        found = (await claim({ ...candidates, usedCount: 0 }, { createdAt: 1, _id: 1 })) as Summary | null;
        if (!found) {
            const count = await assets.countDocuments(candidates);
            if (!count) throw noneFit();
            if (!options.startOver) {
                throw new AssetError(
                    `All ${count} ${noun(kind, count)} ${count === 1 ? "has" : "have"} been used${where}. Add more, mark some as not used on the Assets page, or switch on "Start over" in this step.`,
                );
            }
            // The one used longest ago comes round again. Used at the same moment: the one used fewer times, then the older one.
            found = (await claim(candidates, { lastUsedAt: 1, usedCount: 1, createdAt: 1, _id: 1 })) as Summary | null;
            restarted = true;
            if (!found) throw new AssetError("The asset was deleted while it was being picked. Run the workflow again.");
        }
    }

    return { asset: toAsset(found), folder: await folderName(userId, found.folderId), remaining: await remainingAfter(), total: chosen ? await assets.countDocuments({ userId }) : total, restarted };
}
