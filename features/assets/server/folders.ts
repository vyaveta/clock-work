import "server-only";
import { ObjectId } from "mongodb";
import { MAX_FOLDERS, MAX_FOLDER_NAME } from "../lib/limits";
import type { Folder } from "../types";
import { AssetError, assetsCollection, foldersCollection, toObjectId, type StoredFolder } from "./db";

/** Folders keep assets together. They are flat: one level, no folders inside folders. */

const toFolder = (doc: StoredFolder): Folder => ({ id: String(doc._id), name: doc.name, createdAt: doc.createdAt });

/** A name for the list: one line, no control characters. */
export const cleanFolderName = (name: string) => name.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_FOLDER_NAME);

const sameName = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase();
const missing = () => new AssetError("This folder is no longer in your assets.", 404);

/** By name, so the list reads in order. */
export async function listFolders(userId: string): Promise<Folder[]> {
    const docs = await (await foldersCollection()).find({ userId }).toArray();
    return docs.map(toFolder).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}

export async function createFolder(userId: string, name: string): Promise<Folder> {
    const clean = cleanFolderName(name);
    if (!clean) throw new AssetError("Give the folder a name.");
    const folders = await foldersCollection();
    const existing = await folders.find({ userId }).toArray();
    if (existing.length >= MAX_FOLDERS) throw new AssetError(`You can have up to ${MAX_FOLDERS} folders. Delete one to make another.`, 409);
    if (existing.some((folder) => sameName(folder.name, clean))) throw new AssetError(`You already have a folder called “${clean}”.`, 409);
    const doc: StoredFolder = { _id: new ObjectId(), userId, name: clean, createdAt: new Date() };
    await folders.insertOne(doc);
    return toFolder(doc);
}

export async function renameFolder(userId: string, id: string, name: string): Promise<Folder> {
    const clean = cleanFolderName(name);
    if (!clean) throw new AssetError("Give the folder a name.");
    const _id = toObjectId(id);
    const folders = await foldersCollection();
    const existing = await folders.find({ userId }).toArray();
    const folder = existing.find((candidate) => String(candidate._id) === String(_id));
    if (!folder) throw missing();
    if (existing.some((other) => other !== folder && sameName(other.name, clean))) throw new AssetError(`You already have a folder called “${clean}”.`, 409);
    await folders.updateOne({ _id: folder._id, userId }, { $set: { name: clean } });
    return toFolder({ ...folder, name: clean });
}

/** Deletes the folder only. What was in it stays in the assets, without a folder. */
export async function deleteFolder(userId: string, id: string): Promise<{ moved: number }> {
    const _id = toObjectId(id);
    const folders = await foldersCollection();
    const folder = _id ? await folders.findOne({ _id, userId }) : null;
    if (!folder) throw missing();
    const result = await (await assetsCollection()).updateMany({ userId, folderId: folder._id }, { $set: { folderId: null } });
    await folders.deleteOne({ _id: folder._id, userId });
    return { moved: result.modifiedCount };
}

/** A folder's id as stored, when it is the person's. Null (not a folder) for no folder; an error for one that is gone. */
export async function requireFolder(userId: string, id: string | null | undefined): Promise<ObjectId | null> {
    if (!id) return null;
    const _id = toObjectId(id);
    const folder = _id ? await (await foldersCollection()).findOne({ _id, userId }, { projection: { _id: 1 } }) : null;
    if (!folder) throw new AssetError("That folder is no longer in your assets.", 404);
    return folder._id;
}

/** A folder's name, or an empty string when there is none or it is gone. */
export async function folderName(userId: string, id: ObjectId | string | null | undefined): Promise<string> {
    const _id = id instanceof ObjectId ? id : toObjectId(id);
    if (!_id) return "";
    const folder = await (await foldersCollection()).findOne({ _id, userId }, { projection: { name: 1 } });
    return folder?.name ?? "";
}
