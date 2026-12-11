import { credentialModelsRoute } from "@/features/executions/components/ai-prompt/model-route";
import { listAnthropicModels } from "@/features/executions/components/ai-prompt/models";
import { ANTHROPIC } from "@/features/executions/components/ai-prompt/providers";

export const GET = credentialModelsRoute(ANTHROPIC, ({ value }) => listAnthropicModels(value));
