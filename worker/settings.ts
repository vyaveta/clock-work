/** What this computer remembers: which Clock Work it is connected to, and its key there. In the person's home folder. */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

type Saved = {
  /** By the app's address: a computer can be connected to more than one. */
  apps: Record<string, { key: string }>;
};

export function createSettings(folder = process.env.CLOCK_WORK_HOME || join(homedir(), ".clock-work")) {
  const path = join(folder, "computer.json");

  function load(): Saved {
    if (!existsSync(path)) return { apps: {} };
    try {
      const saved = JSON.parse(readFileSync(path, "utf8")) as Partial<Saved> | null;
      return { apps: saved?.apps ?? {} };
    } catch {
      throw new Error(`${path} can't be read. Delete it and connect this computer again.`);
    }
  }

  function save(saved: Saved) {
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    // Written beside it first, so a computer that is switched off in between keeps the old file.
    const draft = `${path}.new`;
    writeFileSync(draft, JSON.stringify(saved, null, 2), { mode: 0o600 });
    renameSync(draft, path);
  }

  return {
    path,
    apps: () => Object.keys(load().apps),
    keyOf: (app: string) => load().apps[app]?.key,
    remember(app: string, key: string) {
      const { apps } = load();
      save({ apps: { ...apps, [app]: { key } } });
    },
    forget(app: string) {
      const { apps } = load();
      delete apps[app];
      save({ apps });
    },
  };
}
