import { SettingsShell } from "@/features/settings/components/settings-shell"

const Layout = ({ children }: { children: React.ReactNode }) => (
  <SettingsShell>{children}</SettingsShell>
)

export default Layout
