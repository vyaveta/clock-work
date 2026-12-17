/** Where the signed-in owner can load a stored picture from (see app/api/assets/[id]/route.ts). */
export const assetSrc = (id: string, size: "full" | "thumb" = "full") => `/api/assets/${id}${size === "thumb" ? "?size=thumb" : ""}`;
