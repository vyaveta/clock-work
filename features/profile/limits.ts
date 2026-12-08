/** Rules shared by the profile forms and the server that checks them. */

export const MAX_NAME_LENGTH = 100

/** better-auth's own limits for a password. */
export const MIN_PASSWORD_LENGTH = 8
export const MAX_PASSWORD_LENGTH = 128

/** Photos are cropped square and saved at this size: sharp at 80px on a 2x screen. */
export const AVATAR_SIZE = 160
/** A 160px WebP or JPEG is far smaller; this only stops something else from being saved. */
export const MAX_AVATAR_LENGTH = 150_000
export const AVATAR_DATA_URL = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/
