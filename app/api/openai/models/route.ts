import { credentialModelsRoute } from "@/features/executions/components/ai-prompt/model-route";
import { listOpenAiModels } from "@/features/executions/components/ai-prompt/models";
import { OPENAI } from "@/features/executions/components/ai-prompt/providers";

export const GET = credentialModelsRoute(OPENAI, ({ value }) => listOpenAiModels(value));
