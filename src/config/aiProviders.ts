import { AiProvider } from "../api/settings/dto/settingsDto";

interface ProviderInfo {
	label: string;
	modelPlaceholder: string;
	requiresApiKey: boolean;
}

export const AI_PROVIDERS: Record<AiProvider, ProviderInfo> = {
	ollama: {
		label: "Ollama",
		modelPlaceholder: "e.g. gemma4",
		requiresApiKey: false,
	},
	openAI: {
		label: "OpenAI",
		modelPlaceholder: "e.g. gpt-6.1-terra",
		requiresApiKey: true,
	},
	openRouter: {
		label: "OpenRouter",
		modelPlaceholder: "e.g. openai/gpt-6.1-terra",
		requiresApiKey: true,
	},
	gemini: {
		label: "Gemini",
		modelPlaceholder: "e.g. gemini-3.8-flash",
		requiresApiKey: true,
	},
};
