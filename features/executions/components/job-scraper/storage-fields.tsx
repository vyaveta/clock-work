"use client";

import { useState } from "react";
import { DatabaseIcon } from "lucide-react";
import { GoogleAccountPanel } from "@/features/google/components/google-account-panel";
import { SheetPicker } from "@/features/google/components/sheet-picker";
import { ChoiceCards } from "../shared/fields";

export type StorageSettings = { storage: "mongodb" | "sheets"; spreadsheet: string; sheetName: string };

export const toStorageSettings = (data?: Partial<StorageSettings>): StorageSettings => ({
  storage: data?.storage ?? "mongodb",
  spreadsheet: data?.spreadsheet ?? "",
  sheetName: data?.sheetName ?? "Jobs",
});

/**
 * Where job listings are kept: the app's own database, or a Google Sheet.
 * `mode` "write" saves listings there (the tab is created when missing); "read" takes them from there.
 */
export function StorageFields({ mode, value, onChange, error }: {
  mode: "write" | "read";
  value: StorageSettings;
  onChange: (value: StorageSettings) => void;
  error?: string;
}) {
  const [reloadKey, setReloadKey] = useState(0);
  return (
    <div className="space-y-3">
      <ChoiceCards
        label={mode === "write" ? "Save listings to" : "Read jobs from"}
        value={value.storage}
        onChange={(storage) => onChange({ ...value, storage })}
        options={[
          {
            value: "mongodb",
            label: "Clock Work",
            description: mode === "write" ? "Kept in the app. See them on the Job Search Campaign page." : "Jobs saved by Job search in the app",
            icon: DatabaseIcon,
          },
          {
            value: "sheets",
            label: "Google Sheets",
            description: mode === "write" ? "A tab you can sort, filter and share" : "Jobs in a tab written by Job search",
            icon: "/logos/googlesheets.webp",
          },
        ]}
      />
      {value.storage === "sheets" && (
        <div className="space-y-3">
          <GoogleAccountPanel need="sheets" onAccess={() => setReloadKey((current) => current + 1)} />
          <SheetPicker
            id={`storage-${mode}`}
            value={value}
            onChange={(next) => onChange({ ...value, ...next })}
            allowNewTab={mode === "write"}
            missingTabNote={mode === "write"
              ? `There is no "${value.sheetName.trim()}" tab yet. Job search creates it, with tracker columns, on the first run.`
              : `There is no "${value.sheetName.trim()}" tab yet. Job search creates it on its first run, or pick the tab it writes to.`}
            reloadKey={reloadKey}
            error={error}
          />
          <p className="text-xs text-muted-foreground">
            {mode === "write"
              ? "Use a new or empty tab. Job search adds its own columns (job_id, company, title and more) and fills one row per listing."
              : "Use the tab Job search writes to. Rows that already have an email are skipped."}
          </p>
        </div>
      )}
      {value.storage === "mongodb" && error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
