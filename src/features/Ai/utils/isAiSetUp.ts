import SettingsDto from "../../../api/settings/dto/settingsDto";
import { AI_PROVIDERS } from "../../../config/aiProviders";

/** Whether the picked provider has what it needs to answer: a model, and its API key if it takes one. */
export function isAiSetUp({ aiProvider, aiProviders }: SettingsDto) {
	const { modelName, apiKeyIsSet } = aiProviders[aiProvider];
	return (
		!!modelName && (apiKeyIsSet || !AI_PROVIDERS[aiProvider].requiresApiKey)
	);
}
