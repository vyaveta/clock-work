import { CpuIcon, GlobeIcon } from "lucide-react"
import { CredentialLogo } from "@/features/credentials/components/credential-logo"
import type { Service } from "../../services"

/** A service's logo on a tile, as credentials show theirs. */
export function ServiceLogo({ service }: { service: Service }) {
  const Icon = service.id === "browser" ? GlobeIcon : CpuIcon
  return (
    <span
      aria-hidden
      className="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-background"
    >
      {service.credential ? (
        <CredentialLogo type={service.credential} />
      ) : (
        <Icon className="size-5 text-muted-foreground" />
      )}
    </span>
  )
}
