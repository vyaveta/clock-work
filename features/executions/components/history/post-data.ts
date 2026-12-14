/** What a Facebook, Instagram or LinkedIn node reported: the post as published, or as attempted. Shared by server and client. */
export type StoredPost = {
    platform?: "facebook" | "instagram" | "linkedin"
    account?: string
    kind?: "text" | "link" | "photo" | "reel"
    text?: string
    link?: string
    media?: string
    url?: string
    postId?: string
    posted?: boolean
}

export const SOCIAL_NODE_TYPES = new Set(["FACEBOOK_POST", "INSTAGRAM_POST", "LINKEDIN_POST"])

/** The post a social step recorded in its input, if it has one. */
export const asStoredPost = (input: unknown): StoredPost | null =>
    input && typeof input === "object" && "platform" in input ? (input as StoredPost) : null
