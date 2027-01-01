"use client"

import { useState } from "react"
import {
  MoreHorizontalIcon,
  PencilIcon,
  SquarePenIcon,
  Trash2Icon,
} from "lucide-react"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { localDay, shortDay } from "@/features/learning/lib/dates"
import { cn } from "@/lib/utils"
import type { ChatState } from "../hooks/use-chat"
import { useMoney } from "../hooks/use-money"
import { LIMITS } from "../options"
import type { Chat } from "../types"

/** Every chat there was, the latest first. */
export function ChatList({
  chat,
  onPicked,
}: {
  chat: ChatState
  onPicked?: () => void
}) {
  const { today } = useMoney()
  const [naming, setNaming] = useState<Chat | null>(null)
  const [deleting, setDeleting] = useState<Chat | null>(null)
  const { chats, id } = chat
  const open = (to: string | null) => {
    chat.open(to)
    onPicked?.()
  }
  const save = () => {
    const title = naming?.title.trim()
    if (naming && title) void chat.rename(naming.id, title)
    setNaming(null)
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="p-3">
        <Button
          variant="outline"
          className="w-full justify-start"
          onClick={() => open(null)}
        >
          <SquarePenIcon />
          New chat
        </Button>
      </div>
      <nav
        aria-label="Chats"
        className="min-h-0 flex-1 overflow-y-auto px-2 pb-3"
      >
        {chats.isLoading && (
          <div className="space-y-2 px-1" role="status">
            <span className="sr-only">Opening the chats</span>
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
          </div>
        )}
        {chats.error && (
          <p role="alert" className="px-2 text-xs text-destructive">
            {chats.error.message}
          </p>
        )}
        {chats.data?.length === 0 && (
          <p className="px-2 text-xs text-muted-foreground">
            What you and Pika say is kept here.
          </p>
        )}
        <ul className="space-y-0.5">
          {chats.data?.map((one) => {
            const day = localDay(new Date(one.updatedAt))
            return (
              <li key={one.id} className="group relative">
                {naming?.id === one.id ? (
                  <form
                    onSubmit={(event) => {
                      event.preventDefault()
                      save()
                    }}
                  >
                    <Input
                      autoFocus
                      value={naming.title}
                      maxLength={LIMITS.title}
                      aria-label="Name of the chat"
                      onChange={(event) =>
                        setNaming({ ...naming, title: event.target.value })
                      }
                      onBlur={save}
                      onKeyDown={(event) => {
                        if (event.key === "Escape") setNaming(null)
                      }}
                    />
                  </form>
                ) : (
                  <>
                    <button
                      type="button"
                      aria-current={one.id === id ? "page" : undefined}
                      onClick={() => open(one.id)}
                      className={cn(
                        "w-full rounded-lg py-2 pr-9 pl-2.5 text-left text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
                        one.id === id && "bg-accent text-accent-foreground"
                      )}
                    >
                      <span className="block truncate">{one.title}</span>
                      <span className="block text-xs text-muted-foreground">
                        {day === today ? "Today" : shortDay(day)}
                      </span>
                    </button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`More for ${one.title}`}
                          className="absolute top-3 right-1.5"
                        >
                          <MoreHorizontalIcon />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent
                        align="end"
                        // The field for the name takes the focus.
                        onCloseAutoFocus={(event) => event.preventDefault()}
                      >
                        <DropdownMenuItem onSelect={() => setNaming(one)}>
                          <PencilIcon />
                          Rename
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          variant="destructive"
                          onSelect={() => setDeleting(one)}
                        >
                          <Trash2Icon />
                          Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </>
                )}
              </li>
            )
          })}
        </ul>
      </nav>
      <AlertDialog
        open={deleting !== null}
        onOpenChange={(isOpen) => !isOpen && setDeleting(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this chat?</AlertDialogTitle>
            <AlertDialogDescription>
              What you and Pika said in “{deleting?.title}” is deleted from your
              database, with its voice messages. Payments that came from it
              stay, with their screenshots.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => deleting && void chat.remove(deleting.id)}
            >
              Delete the chat
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
