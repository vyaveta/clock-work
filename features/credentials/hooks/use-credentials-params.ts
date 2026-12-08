import { useDeferredValue } from "react";
import { useQueryStates } from "nuqs";
import { credentialsParams } from "../params";

export const useCredentialsParams = () => useQueryStates(credentialsParams);

/**
 * The search and page the list on screen was loaded for. While newer ones load, this lags
 * behind the URL, so the current list stays up instead of a loading placeholder.
 */
export const useShownCredentialsParams = () => {
    const [params] = useCredentialsParams();
    const shown = useDeferredValue(params);
    return { shown, updating: JSON.stringify(shown) !== JSON.stringify(params) };
};
