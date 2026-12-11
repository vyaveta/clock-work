import { NextResponse } from "next/server";
import { listOpenRouterModels } from "@/features/executions/components/ai-prompt/models";

export async function GET() {
  try {
    return NextResponse.json({ models: await listOpenRouterModels() });
  } catch {
    return NextResponse.json({ error: "Unable to load OpenRouter models" }, { status: 502 });
  }
}
