import type { AssetKind } from "./lib/kinds";

export type { AssetKind };

/** A picture, a short video or a document in a person's assets, without its bytes. */
export type Asset = {
    id: string;
    kind: AssetKind;
    /** What it is called in the list. Not necessarily the file's name. */
    name: string;
    /** Text that goes with it, such as a post's caption. May be empty. */
    caption: string;
    /** The folder it is in, or null when it is not in one. */
    folderId: string | null;
    /** What the file really is, from its bytes: image/jpeg, video/mp4, application/pdf… */
    mimeType: string;
    /** In pixels, for a picture or a video. */
    width: number | null;
    height: number | null;
    /** A video's length. */
    durationSeconds: number | null;
    sizeBytes: number;
    /** A small picture to show in lists exists (pictures always have one: the full picture stands in). */
    hasThumb: boolean;
    /** Instagram accepts it as it is: a JPEG or a video of the right shape and size. */
    instagram: boolean;
    /** How many times a workflow has picked it, and when last. */
    usedCount: number;
    lastUsedAt: Date | null;
    createdAt: Date;
};

/** A place to keep assets together. Flat: a folder holds assets, not other folders. */
export type Folder = { id: string; name: string; createdAt: Date };

/** How the Assets step chooses: the next one not used yet, any at random, or one chosen asset. */
export type PickMode = "next" | "random" | "specific";

/** What the Assets step may pick from. */
export type PickKind = "any" | AssetKind;
