/**
 * What one account may keep in its assets (pictures, short videos and documents). The database is shared, so it is
 * kept modest. Written up in documentation/ASSETS_AND_APIFY_NODES.md.
 */
export const MAX_ASSETS = 150;
export const MAX_STORAGE_BYTES = 150 * 1024 * 1024;
export const MAX_FOLDERS = 50;
export const MAX_FOLDER_NAME = 60;

/**
 * The biggest picture or document accepted. A request to the app can be about 4.5 MB on common hosting, so this
 * leaves room for the thumbnail and the form around it. A picture is shrunk by the browser to fit.
 */
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
export const MAX_DOCUMENT_BYTES = 4 * 1024 * 1024;
export const MAX_THUMB_BYTES = 150 * 1024;

/** A short video: far past one request, so it is sent in parts of this size (see server/uploads.ts). */
export const MAX_VIDEO_BYTES = 25 * 1024 * 1024;
export const MAX_VIDEO_SECONDS = 60;
export const UPLOAD_CHUNK_BYTES = 3 * 1024 * 1024;
/** Videos being added at the same time, per account. */
export const MAX_OPEN_UPLOADS = 5;
/** A video upload that was never finished is cleared after this long. */
export const STALE_UPLOAD_MS = 60 * 60 * 1000;

export const MAX_NAME = 120;
/** Instagram's caption limit: a caption saved with an asset is meant for a post. */
export const MAX_CAPTION = 2200;

/** The longest side a stored picture is shrunk to, and the thumbnail's. Instagram shows at most 1440 pixels across. */
export const LONGEST_SIDE = 2048;
export const THUMB_SIDE = 480;

/** Files can be added this many at a time. */
export const MAX_PER_BATCH = 20;

export const megabytes = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;

/** "2,200": written the same way on every machine. Messages are made on the server, so the language of the machine must not decide. */
export const withCommas = (value: number) => value.toLocaleString("en-US");
