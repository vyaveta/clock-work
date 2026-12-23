import "server-only";
import { ObjectId, type Binary, type Collection, type Db } from "mongodb";
import { getMongoDatabase } from "@/lib/mongodb";
import type { AssetKind } from "../lib/kinds";

/**
 * How the assets are laid out in MongoDB. Written up in documentation/ASSETS_AND_APIFY_NODES.md.
 *
 *   library_images   one document per asset. The name is from when only pictures were kept; it is not renamed so
 *                    nothing already saved has to move. Pictures and documents keep their bytes in `content`.
 *   library_chunks   a video's bytes, in parts (a document in MongoDB can be 16 MB at most, and a request is smaller still)
 *   library_uploads  videos that are being added, until their last part arrives
 *   library_folders  the folders
 *   library_link_uses  which links to a person's own storage an Assets step has used. Not the files, and not the links
 *                    either: only a fingerprint of each link, so "next unused" can move on
 */

export type ThumbType = "image/jpeg" | "image/webp";

export type StoredAsset = {
    _id: ObjectId;
    userId: string;
    kind: AssetKind;
    name: string;
    caption: string;
    folderId: ObjectId | null;
    mimeType: string;
    width: number | null;
    height: number | null;
    durationSeconds: number | null;
    sizeBytes: number;
    /** Kept beside the details so "assets Instagram accepts" can be asked of the database. */
    instagram: boolean;
    /** A picture's or a document's bytes. A video has none here. */
    content?: Binary;
    /** A video's bytes are in this many parts of this size, in library_chunks. */
    chunks?: number;
    chunkSize?: number;
    hasThumb?: boolean;
    thumb?: Binary;
    thumbType?: ThumbType;
    usedCount: number;
    lastUsedAt: Date | null;
    createdAt: Date;
};

export type StoredFolder = { _id: ObjectId; userId: string; name: string; createdAt: Date };

export type StoredChunk = { assetId: ObjectId; userId: string; index: number; data: Binary };

export type StoredUpload = {
    _id: ObjectId;
    userId: string;
    name: string;
    caption: string;
    folderId: ObjectId | null;
    sizeBytes: number;
    durationSeconds: number;
    width: number;
    height: number;
    chunkSize: number;
    chunkCount: number;
    /** Known once the first part has arrived and been looked at. */
    mimeType: string | null;
    createdAt: Date;
};

export type StoredLinkUse = {
    /** A fingerprint of the person, the step and the link (see link-uses.ts). */
    _id: string;
    userId: string;
    nodeId: string;
    usedCount: number;
    lastUsedAt: Date;
};

/** Something to tell the person: it is safe to show the message. */
export class AssetError extends Error {
    constructor(message: string, readonly status = 400) {
        super(message);
        this.name = "AssetError";
    }
}

export const toObjectId = (id: string | null | undefined) => (id && /^[0-9a-f]{24}$/i.test(id) ? new ObjectId(id) : null);

/** A stored value's bytes. A Binary can hold more room than data, so only what is filled is taken. */
export const bytesOf = (binary: Binary) => binary.buffer.subarray(0, binary.length());

const state = globalThis as typeof globalThis & { __clockWorkAssetSetup?: Promise<void> };

async function prepare(db: Db) {
    const assets = db.collection<StoredAsset>("library_images");
    // Indexes are only an optimisation: a database that refuses to make them still works.
    await Promise.all([
        assets.createIndexes([
            { key: { userId: 1, createdAt: 1 }, name: "user_created" },
            { key: { userId: 1, kind: 1, usedCount: 1, createdAt: 1 }, name: "user_kind_unused" },
            { key: { userId: 1, folderId: 1, createdAt: 1 }, name: "user_folder" },
            { key: { userId: 1, instagram: 1, usedCount: 1, createdAt: 1 }, name: "user_instagram_unused" },
        ]),
        db.collection<StoredFolder>("library_folders").createIndexes([{ key: { userId: 1, createdAt: 1 }, name: "user_created" }]),
        db.collection<StoredChunk>("library_chunks").createIndexes([{ key: { assetId: 1, index: 1 }, name: "asset_part", unique: true }]),
        db.collection<StoredUpload>("library_uploads").createIndexes([{ key: { createdAt: 1 }, name: "created" }, { key: { userId: 1 }, name: "user" }]),
        db.collection<StoredLinkUse>("library_link_uses").createIndexes([{ key: { userId: 1, nodeId: 1, lastUsedAt: 1 }, name: "step_last_used" }]),
    ]).catch(() => undefined);

    // Pictures saved before there were videos, documents and folders have no kind. This gives them one; it changes
    // nothing that has it already, so running it again does nothing.
    await assets.updateMany({ kind: { $exists: false } }, { $set: { kind: "image", mimeType: "image/jpeg", folderId: null } });
}

async function ready() {
    const db = await getMongoDatabase();
    state.__clockWorkAssetSetup ??= prepare(db).catch((error) => {
        // Tried again on the next use, not remembered as done.
        state.__clockWorkAssetSetup = undefined;
        throw error;
    });
    await state.__clockWorkAssetSetup;
    return db;
}

export const assetsCollection = async (): Promise<Collection<StoredAsset>> => (await ready()).collection<StoredAsset>("library_images");
export const foldersCollection = async (): Promise<Collection<StoredFolder>> => (await ready()).collection<StoredFolder>("library_folders");
export const chunksCollection = async (): Promise<Collection<StoredChunk>> => (await ready()).collection<StoredChunk>("library_chunks");
export const uploadsCollection = async (): Promise<Collection<StoredUpload>> => (await ready()).collection<StoredUpload>("library_uploads");
export const linkUsesCollection = async (): Promise<Collection<StoredLinkUse>> => (await ready()).collection<StoredLinkUse>("library_link_uses");
