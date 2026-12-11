import { credentialModelsRoute } from "@/features/executions/components/ai-prompt/model-route";
import { listCloudflareModels, ModelListError } from "@/features/executions/components/ai-prompt/models";
import { CLOUDFLARE } from "@/features/executions/components/ai-prompt/providers";

export const GET = credentialModelsRoute(CLOUDFLARE, async ({ value, details }) => {
  if (!details.accountId) throw new ModelListError("This credential has no account ID. Open it and add one.", 404);
  return listCloudflareModels(details.accountId, value);
});
