"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import { getSheetsConnectionStatus } from "../google-sheets/actions";
import { GOOGLE_WORKSPACE_SCOPES } from "../google-sheets/scope";

export type StorageSettings = { storage: "mongodb" | "sheets"; spreadsheet: string; sheetName: string };

export const toStorageSettings = (data?: Partial<StorageSettings>): StorageSettings => ({
  storage: data?.storage ?? "mongodb",
  spreadsheet: data?.spreadsheet ?? "",
  sheetName: data?.sheetName ?? "Jobs",
});

export function StorageFields({ open, label, value, onChange, error }: {
  open: boolean;
  label: string;
  value: StorageSettings;
  onChange: (value: StorageSettings) => void;
  error?: string;
}) {
  const [connected, setConnected] = useState<boolean | null>(null);

  useEffect(() => {
    if (open && value.storage === "sheets") getSheetsConnectionStatus().then(setConnected);
  }, [open, value.storage]);

  return (
    <div className="space-y-3">
      <p className="text-sm font-medium">{label}</p>
      <div className="grid grid-cols-2 gap-2">
        {([["mongodb", "App database (MongoDB)"], ["sheets", "Google Sheets"]] as const).map(([id, text]) => (
          <button key={id} type="button" aria-pressed={value.storage === id} onClick={() => onChange({ ...value, storage: id })}
            className={`rounded-xl border px-3 py-2.5 text-sm transition hover:border-primary/50 ${value.storage === id ? "border-primary bg-primary/5 font-medium ring-1 ring-primary/20" : "bg-background text-muted-foreground"}`}>
            {text}
          </button>
        ))}
      </div>
      {value.storage === "sheets" && (
        <div className="space-y-2 rounded-xl border bg-muted/20 p-3">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span>{connected === null ? "Checking Google connection…" : connected ? "Google Sheets connected" : "Google Sheets not connected"}</span>
            <Button type="button" variant="outline" size="sm" onClick={() => authClient.linkSocial({ provider: "google", scopes: GOOGLE_WORKSPACE_SCOPES, callbackURL: window.location.href })}>
              {connected ? "Reconnect" : "Connect"}
            </Button>
          </div>
          <Input aria-label="Spreadsheet URL or ID" placeholder="Spreadsheet URL or ID" value={value.spreadsheet} onChange={(event) => onChange({ ...value, spreadsheet: event.target.value })} />
          <Input aria-label="Tab name" placeholder="Tab name" value={value.sheetName} onChange={(event) => onChange({ ...value, sheetName: event.target.value })} />
          <p className="text-xs text-muted-foreground">Job Search creates the tab and tracker columns if they are missing.</p>
        </div>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
