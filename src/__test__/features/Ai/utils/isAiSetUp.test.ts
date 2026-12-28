import SettingsDto from "../../../../api/settings/dto/settingsDto";
import { isAiSetUp } from "../../../../features/Ai/utils/isAiSetUp";

function settings(
	aiProvider: "ollama" | "openAI",
	modelName: string | null,
	apiKeyIsSet: boolean,
) {
	return {
		aiProvider,
		aiProviders: { [aiProvider]: { modelName, apiKeyIsSet } },
	} as unknown as SettingsDto;
}

describe("isAiSetUp", () => {
	it.each([
		["signed in", { email: null }, true],
		["signed out", null, false],
	])(
		"Should need an account for ChatGPT when %s",
		(_state, account, expected) => {
			// Arrange

			const chatGpt = { modelName: "gpt", apiKeyIsSet: false, account };

			// Act

			const actual = isAiSetUp({
				aiProvider: "chatGpt",
				aiProviders: { chatGpt },
			} as unknown as SettingsDto);

			// Assert

			expect(actual).toBe(expected);
		},
	);

	it.each([
		["ollama", "gemma4", false, true],
		["ollama", null, false, false],
		["openAI", "gpt", true, true],
		["openAI", "gpt", false, false],
	] as const)(
		"Should tell when %s with model %s and an API key set %s is ready: %s",
		(provider, model, apiKeyIsSet, expected) => {
			// Arrange & Act

			const actual = isAiSetUp(settings(provider, model, apiKeyIsSet));

			// Assert

			expect(actual).toBe(expected);
		},
	);
});
