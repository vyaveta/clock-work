import AppHeader from "@/components/layout/app-header"
import { getSession } from "@/lib/auth-utils"

const Layout = async ({ children }: { children: React.ReactNode }) => {
    // The session is read once for the request (the dashboard layout above asks for it too); the header only needs to know whether anyone is signed in.
    const session = await getSession()
    return (
        <>
            <AppHeader signedIn={!!session} />
            <main className="flex-1">
                {children}
            </main>
        </>
    )
}

export default Layout
