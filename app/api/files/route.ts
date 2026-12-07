import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { saveUploadedFile } from "@/features/files/server/store";

/** Upload one file to attach to emails later. */
export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });
  const file = (await request.formData()).get("file");
  if (!(file instanceof File)) return Response.json({ error: "Choose a file to upload." }, { status: 400 });
  try {
    return Response.json(await saveUploadedFile(session.user.id, file));
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Upload failed." }, { status: 400 });
  }
}
