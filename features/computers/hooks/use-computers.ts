import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { useTRPC } from "@/trpc/client"
import type { Latest } from "../command"

/** While developing, the program is started from the project's folder, and there is no packed one. */
export const inDevelopment = process.env.NODE_ENV === "development"

/** The person's own computers. `everyMs`: how often to look again. */
export const useComputers = ({ everyMs = 30_000, enabled = true } = {}) => {
  const trpc = useTRPC()
  return useQuery(
    trpc.computers.list.queryOptions(undefined, {
      enabled,
      refetchInterval: everyMs,
      refetchOnWindowFocus: true,
    })
  )
}

/** The current version of the program, which is on the app's own address. Null when the app was built without it. */
export const useLatestProgram = () =>
  useQuery({
    queryKey: ["computer-program"],
    enabled: !inDevelopment,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const response = await fetch("/computer/latest.json", {
        cache: "no-cache",
      })
      if (response.status === 404) return null
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return (await response.json()) as Latest
    },
  })

function useRefresh() {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries(trpc.computers.list.pathFilter())
}

/** Makes a code to connect a computer with. */
export const useStartLink = () => {
  const trpc = useTRPC()
  return useMutation(trpc.computers.startLink.mutationOptions())
}

export const useCheckComputer = (name: string) => {
  const trpc = useTRPC()
  const refresh = useRefresh()
  return useMutation(
    trpc.computers.check.mutationOptions({
      onSuccess: ({ answers, slow }) => {
        if (answers) toast.success(`${name} answers`)
        else if (slow)
          toast(`${name} hasn't answered yet`, {
            description:
              "Messages don't reach it right away, so it only asks every 45 seconds. Look again in a minute.",
          })
        else
          toast.error(`${name} doesn't answer`, {
            description:
              "It is off or asleep, has no internet, or the program isn't running on it.",
          })
      },
      onError: (error) =>
        toast.error("Could not check it", { description: error.message }),
      onSettled: () => refresh(),
    })
  )
}

export const useUnlinkComputer = (name: string) => {
  const trpc = useTRPC()
  const refresh = useRefresh()
  return useMutation(
    trpc.computers.unlink.mutationOptions({
      onSuccess: () => toast.success(`${name} is disconnected`),
      onError: (error) =>
        toast.error("Could not disconnect it", { description: error.message }),
      onSettled: () => refresh(),
    })
  )
}
