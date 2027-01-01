"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Spinner } from "@/components/ui/spinner"
import { eraseVault } from "../client/api"
import { useTask } from "../hooks/use-vault"
import { PRIVATE, Problem } from "./fields"

/** Deleting the vault and everything in it. */
export function Erase({ onErased }: { onErased: () => void }) {
  const [typed, setTyped] = useState("")
  const { busy, problem, run } = useTask()
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (typed.trim().toLowerCase() !== "erase") return
        void run(async () => {
          await eraseVault()
          onErased()
        })
      }}
    >
      <p className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
        This deletes every password and note in your vault, for good. It
        can&apos;t be undone.
      </p>
      <div className="space-y-1.5">
        <Label htmlFor="keeper-erase">Type erase to go on</Label>
        <Input
          {...PRIVATE}
          id="keeper-erase"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
        />
      </div>
      <Problem>{problem}</Problem>
      <Button
        type="submit"
        variant="destructive"
        className="w-full"
        disabled={typed.trim().toLowerCase() !== "erase" || busy}
      >
        {busy && <Spinner />}
        Delete my vault
      </Button>
    </form>
  )
}
