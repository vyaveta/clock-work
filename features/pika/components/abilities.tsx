import { COMMANDS, isForAdmins } from "../lib/commands"
import { ABILITIES } from "../lib/examples"

/** Everything Pika can do, as things to say. Picking one hands it over, to be changed before it is sent. */
export function Abilities({
  isAdmin,
  onPick,
}: {
  isAdmin: boolean
  onPick: (example: string) => void
}) {
  return (
    // Things to say aren't what is on the page.
    <div className="space-y-3" data-pika="frame">
      {ABILITIES.filter(
        ({ commands }) => isAdmin || !commands.every(isForAdmins)
      ).map(({ title, commands }) => (
        <section key={title}>
          <h3 className="mb-1.5 text-xs font-medium text-muted-foreground">
            {title}
          </h3>
          <ul className="flex flex-wrap gap-1.5">
            {commands
              .flatMap((id) => COMMANDS[id].examples)
              .map((example) => (
                <li key={example} className="max-w-full">
                  <Example words={example} onPick={onPick} />
                </li>
              ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

/** One thing to say, as a button. */
export function Example({
  words,
  onPick,
}: {
  words: string
  onPick: (words: string) => void
}) {
  return (
    <button
      type="button"
      onClick={() => onPick(words)}
      className="max-w-full rounded-2xl border bg-background px-3 py-1.5 text-left text-xs text-foreground/85 transition-colors outline-none hover:border-primary/40 hover:bg-accent hover:text-accent-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      {words}
    </button>
  )
}
