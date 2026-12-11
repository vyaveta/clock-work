import { NextResponse } from "next/server";
import { listNvidiaModels } from "@/features/executions/components/ai-prompt/models";

export async function GET() {
  try {
    return NextResponse.json({ models: await listNvidiaModels() });
  } catch {
    return NextResponse.json({ error: "Unable to load NVIDIA models" }, { status: 502 });
  }
}
