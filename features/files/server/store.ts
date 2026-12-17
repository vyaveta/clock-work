import "server-only";
import { Binary, ObjectId } from "mongodb";
import { getMongoDatabase } from "@/lib/mongodb";

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
/** Gmail rejects messages over 25 MB; base64 adds about a third. */
export const MAX_ATTACHMENTS_BYTES = 18 * 1024 * 1024;

const ALLOWED_TYPES: Record<string, string> = {
    pdf: "application/pdf",
    doc: "application/msword",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    txt: "text/plain",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
};
export const ALLOWED_EXTENSIONS = Object.keys(ALLOWED_TYPES);

type StoredFile = { _id: ObjectId; userId: string; fileName: string; mimeType: string; sizeBytes: number; content: Binary; createdAt: Date };
export type Attachment = { fileName: string; mimeType: string; content: Uint8Array };

const collection = async () => (await getMongoDatabase()).collection<StoredFile>("uploaded_files");

/** Saves an upload for one user; the type comes from the extension, never from the browser. */
export async function saveUploadedFile(userId: string, file: File) {
    const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
    const mimeType = ALLOWED_TYPES[extension];
    if (!mimeType) throw new Error(`Allowed files: ${ALLOWED_EXTENSIONS.join(", ")}.`);
    if (file.size === 0) throw new Error("The file is empty.");
    if (file.size > MAX_FILE_BYTES) throw new Error("Files must be 10 MB or smaller.");
    const fileName = file.name.replace(/[\r\n"\/]/g, "_").slice(0, 200);
    const result = await (await collection()).insertOne({
        _id: new ObjectId(), userId, fileName, mimeType, sizeBytes: file.size,
        content: new Binary(new Uint8Array(await file.arrayBuffer())), createdAt: new Date(),
    });
    return { id: String(result.insertedId), name: fileName, sizeBytes: file.size };
}

/** Files are only returned to their owner; unknown or foreign ids are an error. */
export async function getUploadedFiles(userId: string, ids: string[]): Promise<Attachment[]> {
    if (!ids.length) return [];
    if (!ids.every((id) => ObjectId.isValid(id))) throw new Error("An attachment is missing. Choose it again.");
    const files = await (await collection()).find({ userId, _id: { $in: ids.map((id) => new ObjectId(id)) } }).toArray();
    if (files.length !== new Set(ids).size) throw new Error("An attachment was deleted or belongs to another account. Choose it again.");
    return files.map((file) => ({ fileName: file.fileName, mimeType: file.mimeType, content: new Uint8Array(file.content.buffer) }));
}

/** One file, only if it is this user's. */
export async function getOwnedUploadedFile(userId: string, id: string): Promise<Attachment | null> {
    if (!ObjectId.isValid(id)) return null;
    const file = await (await collection()).findOne({ _id: new ObjectId(id), userId });
    return file ? { fileName: file.fileName, mimeType: file.mimeType, content: new Uint8Array(file.content.buffer) } : null;
}

/** One file by id, for a signed public link (the signature is the permission check). */
export async function getUploadedFileById(id: string): Promise<Attachment | null> {
    if (!ObjectId.isValid(id)) return null;
    const file = await (await collection()).findOne({ _id: new ObjectId(id) });
    return file ? { fileName: file.fileName, mimeType: file.mimeType, content: new Uint8Array(file.content.buffer) } : null;
}

export async function ownsUploadedFile(userId: string, id: string) {
    return ObjectId.isValid(id) && Boolean(await (await collection()).countDocuments({ userId, _id: new ObjectId(id) }, { limit: 1 }));
}
