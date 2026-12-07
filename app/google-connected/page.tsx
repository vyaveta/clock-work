import { GoogleConnected } from "./google-connected"

export const metadata = { title: "Google connection" }

/** Google sends the connect popup here. It tells the page that opened it, then closes. */
export default async function GoogleConnectedPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
    const { error } = await searchParams
    return <GoogleConnected error={error ?? null} />
}
