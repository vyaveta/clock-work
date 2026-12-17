/*
 * What a post preview is told about an uploaded picture. Previews take one string: a web address, or
 * "file:" followed by the file's id, a slash and its name, which is how the picture itself can be shown.
 * "file:" with only a name stands for a picture that is not uploaded yet.
 */

const REF = /^file:([0-9a-f]{24})\/([\s\S]*)$/;

/** Where the signed-in owner can load an uploaded picture from (see app/api/files/[id]/route.ts). */
export const uploadedImageUrl = (id: string) => `/api/files/${id}`;

/** The text to give a preview for an uploaded picture, or for one that is still to be chosen. */
export const uploadedRef = (file: { id: string; name: string } | null | undefined, placeholder = "Your image") =>
    file ? `file:${file.id}/${file.name}` : `file:${placeholder}`;

/** The id (once the picture is uploaded) and name to show, or null when `value` is not an upload. */
export function readUploadedRef(value: string | null | undefined): { id: string | null; name: string } | null {
    if (!value?.startsWith("file:")) return null;
    const match = REF.exec(value);
    return match ? { id: match[1], name: match[2] } : { id: null, name: value.slice(5) };
}
