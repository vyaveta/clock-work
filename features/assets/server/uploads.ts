import "server-only";
import { Binary, ObjectId } from "mongodb";
import { sniffVideo } from "../lib/kinds";
import { MAX_CAPTION, MAX_OPEN_UPLOADS, MAX_THUMB_BYTES, MAX_VIDEO_BYTES, MAX_VIDEO_SECONDS, STALE_UPLOAD_MS, UPLOAD_CHUNK_BYTES, megabytes, withCommas } from "../lib/limits";
import type { Asset } from "../types";
import { AssetError, assetsCollection, chunksCollection, toObjectId, uploadsCollection, type StoredAsset, type StoredUpload } from "./db";
import { requireFolder } from "./folders";
import { cleanCaption, cleanName, ensureRoom, insertVideo, thumbKind, toAsset, usageOf, videoFits } from "./store";

/**
 * Adding a video. A request to the app can be about 4.5 MB on common hosting, so the browser sends the video in
 * parts of 3 MB: one call to start (the details are checked and room is kept), one call per part, one to finish.
 * A part can be sent again (a lost answer, a retry) and only the last copy is kept. Written up in
 * documentation/ASSETS_AND_APIFY_NODES.md.
 */

const lost = () => new AssetError("This upload has expired. Start adding the video again.", 404);

export type VideoDetails = {
    name: string;
    caption?: string;
    folderId?: string | null;
    sizeBytes: number;
    /** What the browser read from the video: it is shown to the person and decides whether Instagram takes it. */
    durationSeconds: number;
    width: number;
    height: number;
};

/** Clears uploads that were never finished, with the parts they left. */
export async function clearStaleUploads(now = Date.now()) {
    const uploads = await uploadsCollection();
    const stale = await uploads.find({ createdAt: { $lt: new Date(now - STALE_UPLOAD_MS) } }, { projection: { _id: 1 } }).toArray();
    if (!stale.length) return 0;
    const ids = stale.map((upload) => upload._id);
    await (await chunksCollection()).deleteMany({ assetId: { $in: ids } });
    await uploads.deleteMany({ _id: { $in: ids } });
    return ids.length;
}

export async function startUpload(userId: string, details: VideoDetails): Promise<{ uploadId: string; chunkSize: number; chunkCount: number }> {
    const { sizeBytes, durationSeconds, width, height } = details;
    if (!Number.isInteger(sizeBytes) || sizeBytes <= 0) throw new AssetError("The video is empty.");
    if (sizeBytes > MAX_VIDEO_BYTES) throw new AssetError(`The video is ${megabytes(sizeBytes)}, over the ${megabytes(MAX_VIDEO_BYTES)} limit for a short video.`, 413);
    if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) throw new AssetError("The video's length could not be read.");
    // A little room: a browser rounds the length.
    if (durationSeconds > MAX_VIDEO_SECONDS + 0.5) throw new AssetError(`The video is ${Math.round(durationSeconds)} seconds long. A short video can be up to ${MAX_VIDEO_SECONDS} seconds.`, 413);
    if (![width, height].every((side) => Number.isInteger(side) && side >= 1 && side <= 8192)) throw new AssetError("The video's size in pixels could not be read.");
    const caption = cleanCaption(details.caption ?? "");
    if (caption.length > MAX_CAPTION) throw new AssetError(`A caption can be up to ${withCommas(MAX_CAPTION)} characters.`);

    await clearStaleUploads();
    const uploads = await uploadsCollection();
    const open = await uploads.find({ userId }).toArray();
    if (open.length >= MAX_OPEN_UPLOADS) throw new AssetError("Several videos are being added already. Wait for them to finish.", 429);
    // Videos still being added keep their room, so starting many cannot get past the limit.
    const used = await usageOf(userId);
    ensureRoom({ count: used.count + open.length, bytes: used.bytes + open.reduce((sum, upload) => sum + upload.sizeBytes, 0) }, sizeBytes);
    const folderId = await requireFolder(userId, details.folderId);

    const doc: StoredUpload = {
        _id: new ObjectId(),
        userId,
        name: cleanName(details.name) || "Video",
        caption,
        folderId,
        sizeBytes,
        durationSeconds,
        width,
        height,
        chunkSize: UPLOAD_CHUNK_BYTES,
        chunkCount: Math.ceil(sizeBytes / UPLOAD_CHUNK_BYTES),
        mimeType: null,
        createdAt: new Date(),
    };
    await uploads.insertOne(doc);
    return { uploadId: String(doc._id), chunkSize: doc.chunkSize, chunkCount: doc.chunkCount };
}

/** Keeps one part. The first is looked at: it must be a video, whatever the file was called. */
export async function receivePart(userId: string, uploadId: string, index: number, bytes: Uint8Array): Promise<{ index: number }> {
    const _id = toObjectId(uploadId);
    const uploads = await uploadsCollection();
    const upload = _id ? await uploads.findOne({ _id, userId }) : null;
    if (!_id || !upload) throw lost();
    if (!Number.isInteger(index) || index < 0 || index >= upload.chunkCount) throw new AssetError("That part does not belong to this video.");
    const expected = index < upload.chunkCount - 1 ? upload.chunkSize : upload.sizeBytes - upload.chunkSize * (upload.chunkCount - 1);
    if (bytes.byteLength !== expected) throw new AssetError(`That part is ${withCommas(bytes.byteLength)} bytes, not the ${withCommas(expected)} expected. Start adding the video again.`);
    if (index === 0) {
        const format = sniffVideo(bytes);
        if (!format) throw new AssetError("That is not an MP4, MOV or WebM video.", 415);
        await uploads.updateOne({ _id, userId }, { $set: { mimeType: format.mimeType } });
    }
    await (await chunksCollection()).updateOne({ assetId: _id, index }, { $set: { userId, data: new Binary(bytes) } }, { upsert: true });
    return { index };
}

/** Makes the video an asset once every part has arrived. Asking again after it worked gives the same asset. */
export async function finishUpload(userId: string, uploadId: string, thumb?: Uint8Array | null): Promise<Asset> {
    const _id = toObjectId(uploadId);
    if (!_id) throw lost();
    const uploads = await uploadsCollection();
    const upload = await uploads.findOne({ _id, userId });
    if (!upload) {
        const done = await (await assetsCollection()).findOne({ _id, userId }, { projection: { content: 0, thumb: 0, thumbType: 0 } });
        if (done) return toAsset(done);
        throw lost();
    }
    if (!upload.mimeType) throw new AssetError("The start of the video never arrived. Start adding it again.", 409);
    const parts = await (await chunksCollection()).countDocuments({ assetId: _id });
    if (parts !== upload.chunkCount) throw new AssetError(`${upload.chunkCount - parts} of ${upload.chunkCount} parts of the video never arrived. Start adding it again.`, 409);

    // Other files may have been added while this one was sent.
    ensureRoom(await usageOf(userId), upload.sizeBytes);
    // A folder deleted in the meantime just leaves the video without one.
    const folderId = upload.folderId ? await requireFolder(userId, String(upload.folderId)).catch(() => null) : null;
    const thumbType = thumb && thumb.byteLength <= MAX_THUMB_BYTES ? thumbKind(thumb) : null;

    const doc: StoredAsset = {
        _id,
        userId,
        kind: "video",
        name: upload.name,
        caption: upload.caption,
        folderId,
        mimeType: upload.mimeType,
        width: upload.width,
        height: upload.height,
        durationSeconds: upload.durationSeconds,
        sizeBytes: upload.sizeBytes,
        instagram: videoFits(upload.mimeType, upload.durationSeconds),
        chunks: upload.chunkCount,
        chunkSize: upload.chunkSize,
        hasThumb: Boolean(thumbType && thumb),
        ...(thumbType && thumb ? { thumb: new Binary(thumb), thumbType } : {}),
        usedCount: 0,
        lastUsedAt: null,
        createdAt: new Date(),
    };
    let asset: Asset;
    try {
        asset = await insertVideo(doc);
    } catch (error) {
        if ((error as { code?: number }).code !== 11000) throw error;
        // Another call to finish this same upload got there first (a retry while the first was still working): it is the same asset.
        const done = await (await assetsCollection()).findOne({ _id, userId }, { projection: { content: 0, thumb: 0, thumbType: 0 } });
        if (!done) throw error;
        asset = toAsset(done);
    }
    await uploads.deleteOne({ _id });
    return asset;
}

/** Throws away an upload that was started and given up on. Never touches a video that was finished. */
export async function cancelUpload(userId: string, uploadId: string) {
    const _id = toObjectId(uploadId);
    if (!_id) return;
    const uploads = await uploadsCollection();
    if (!(await uploads.findOne({ _id, userId }, { projection: { _id: 1 } }))) return;
    await (await chunksCollection()).deleteMany({ assetId: _id });
    await uploads.deleteOne({ _id, userId });
}
