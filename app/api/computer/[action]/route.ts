import { computerApi } from "@/features/computers/server/api"

export const maxDuration = 30

/** The program on someone's own computer talks to the app here. See documentation/MY_COMPUTER.md. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ action: string }> }
) {
  return computerApi((await params).action, request)
}
