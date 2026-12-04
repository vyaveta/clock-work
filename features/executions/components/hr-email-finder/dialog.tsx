"use client";

import { useEffect, useState, type FormEvent } from "react";
import { MailSearch, Search } from "lucide-react";
import z from "zod";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { StorageFields, toStorageSettings, type StorageSettings } from "../job-scraper/storage-fields";

const schema = z.object({
  storage: z.enum(["mongodb", "sheets"]),
  spreadsheet: z.string().trim(),
  sheetName: z.string().trim(),
  maxJobs: z.number().int().min(1).max(50),
  variableName: z.string().trim().regex(/^[A-Za-z_$][A-Za-z0-9_$]*$/, "Use a valid variable name"),
});

export type HrEmailFinderForm = z.infer<typeof schema>;

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: HrEmailFinderForm) => void;
  defaultValues?: Partial<HrEmailFinderForm>;
};

export function HrEmailFinderDialog({ open, onOpenChange, onSubmit, defaultValues }: Props) {
  const [maxJobs, setMaxJobs] = useState(25);
  const [variableName, setVariableName] = useState("hrContacts");
  const [error, setError] = useState("");
  const [storage, setStorage] = useState<StorageSettings>(toStorageSettings());
  const [storageError, setStorageError] = useState("");

  useEffect(() => {
    if (!open) return;
    setMaxJobs(defaultValues?.maxJobs ?? 25);
    setVariableName(defaultValues?.variableName ?? "hrContacts");
    setError("");
    setStorage(toStorageSettings(defaultValues));
    setStorageError("");
  }, [open, defaultValues]);

  const handleSave = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (storage.storage === "sheets" && (!storage.spreadsheet.trim() || !storage.sheetName.trim())) {
      setStorageError("Enter the spreadsheet URL and tab name");
      return;
    }
    const result = schema.safeParse({ maxJobs, variableName, ...storage });
    if (!result.success) {
      setError(result.error.flatten().fieldErrors.variableName?.[0] ?? "Choose a valid search limit");
      return;
    }
    onSubmit(result.data);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <div className="mb-1 flex size-11 items-center justify-center rounded-2xl bg-primary/10 text-primary"><MailSearch className="size-5" /></div>
          <DialogTitle>Find HR Emails (Web Scraping)</DialogTitle>
          <DialogDescription>Uses web scraping of job posts and company websites. Many companies publish no email, so expect gaps. General inboxes such as info@ are kept apart from HR addresses.</DialogDescription>
        </DialogHeader>

        <form className="mt-3 space-y-5" onSubmit={handleSave}>
          <StorageFields open={open} label="Read jobs from" value={storage} onChange={(next) => { setStorage(next); setStorageError(""); }} error={storageError} />

          <Field>
            <FieldLabel htmlFor="hr-max-jobs">Maximum jobs to check</FieldLabel>
            <select id="hr-max-jobs" className="h-10 rounded-lg border bg-background px-3 text-sm" value={maxJobs} onChange={(event) => setMaxJobs(Number(event.target.value))}>
              <option value={10}>10 jobs</option>
              <option value={25}>25 jobs</option>
              <option value={50}>50 jobs</option>
            </select>
            <FieldDescription>We only collect publicly listed addresses. Rows that already have an email are left alone.</FieldDescription>
          </Field>

          <Field data-invalid={!!error}>
            <FieldLabel htmlFor="hr-output-variable">Save results as</FieldLabel>
            <Input id="hr-output-variable" value={variableName} onChange={(event) => { setVariableName(event.target.value); setError(""); }} />
            <FieldDescription>Use <code>{`{{${variableName || "hrContacts"}.jobs}}`}</code> in later workflow steps.</FieldDescription>
            {error && <FieldError errors={[{ message: error }]} />}
          </Field>

          <div className="flex justify-end gap-2 border-t pt-4">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" className="gap-2"><Search className="size-4" /> Save settings</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
