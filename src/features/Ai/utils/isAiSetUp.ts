import SettingsDto from "../../../api/settings/dto/settingsDto";
import { AI_PROVIDERS } from "../../../config/aiProviders";

/** Whether the picked provider has what it needs to answer: a model, and its API key or account if it takes one. */
export function isAiSetUp({ aiProvider, aiProviders }: SettingsDto) {
	const { modelName, apiKeyIsSet, account } = aiProviders[aiProvider];
	const hasAccess = {
		none: true,
		app: true,
		apiKey: apiKeyIsSet,
		account: !!account,
	}[AI_PROVIDERS[aiProvider].access];
	return !!modelName && hasAccess;
}
