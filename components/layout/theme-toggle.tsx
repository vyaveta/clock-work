"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { MoonIcon, SunIcon } from "lucide-react";
import { Switch } from "@/components/ui/switch";

/** Light / dark switch. The theme is only known in the browser, so it renders after mount. */
export function ThemeToggle() {
    const { resolvedTheme, setTheme } = useTheme();
    const [mounted, setMounted] = useState(false);
    useEffect(() => setMounted(true), []);

    const isDark = mounted && resolvedTheme === "dark";
    return (
        <label data-pika="frame" className="flex cursor-pointer items-center gap-2 text-muted-foreground">
            <SunIcon className="size-4" />
            <Switch
                checked={isDark}
                disabled={!mounted}
                onCheckedChange={(checked) => setTheme(checked ? "dark" : "light")}
                aria-label="Dark mode"
            />
            <MoonIcon className="size-4" />
        </label>
    );
}
