import { ExternalLinkIcon, EyeIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { choose } from "../client/session"
import type { Chosen } from "../lib/finds"

/**
 * What Pika found in shops. The name opens it in the person's own browser, where they are signed in and can buy it.
 * No pictures: loading those would tell each shop who is looking.
 */
export function ProductCards({ finds }: { finds: Chosen[] }) {
  return (
    <ol className="space-y-2">
      {finds.map(({ number, name, price, site, address, why }, index) => (
        <li key={number} className="rounded-xl border bg-background/60 p-3">
          <div className="flex items-start gap-2">
            <span
              aria-hidden
              className="mt-px text-xs text-muted-foreground tabular-nums"
            >
              {index + 1}
            </span>
            <div className="min-w-0 flex-1">
              <a
                href={address}
                target="_blank"
                rel="noopener noreferrer"
                className="line-clamp-2 font-medium break-words underline-offset-4 hover:underline"
              >
                {name}
              </a>
              <p className="mt-0.5 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{price}</span>
                {" · "}
                {site}
              </p>
              {why && <p className="mt-1 text-xs break-words">{why}</p>}
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Button asChild size="xs">
                  <a href={address} target="_blank" rel="noopener noreferrer">
                    <ExternalLinkIcon />
                    Open in a new tab
                    <span className="sr-only">: {name}</span>
                  </a>
                </Button>
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() =>
                    void choose({
                      label: `Show me ${name}`,
                      steps: [{ do: "open_product", with: { number } }],
                    })
                  }
                >
                  <EyeIcon />
                  Show me here
                  <span className="sr-only">: {name}</span>
                </Button>
              </div>
            </div>
          </div>
        </li>
      ))}
    </ol>
  )
}
