import { useQuery } from "@tanstack/react-query"
import { authClient } from "@/lib/auth-client"

export const useSubcription = () => {
    return useQuery({
        queryKey: ['subscription'],
        queryFn: async () => {
            const { data } = await authClient.customer.state()
            return data
        }
    })
}

export const useHasActiveSubcription = () => {
    const { data: customerState, isLoading, ...rest } = useSubcription()

    const hasActiveSubscription = customerState?.active_subscriptions && customerState.active_subscriptions.length > 0;

    return { hasActiveSubscription, subscription: customerState?.active_subscriptions?.[0], isLoading, ...rest }
}