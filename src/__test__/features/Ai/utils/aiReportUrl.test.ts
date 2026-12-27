import SettingsDto from "../../../../api/settings/dto/settingsDto";
import { aiReportUrl } from "../../../../features/Ai/utils/aiReportUrl";

function settings(modelName: string | null) {
	return {
		aiProvider: "openAI",
		aiProviders: { openAI: { modelName, apiKeyIsSet: true } },
	} as unknown as SettingsDto;
}

describe("aiReportUrl", () => {
	it("Should open a new issue naming the provider and model when a model is set", () => {
		// Arrange & Act

		const actual = new URL(aiReportUrl(settings("some/model & more")));

		// Assert

		expect(actual.origin + actual.pathname).toBe(
			"https://github.com/ambercrew/amber/issues/new",
		);
		expect(actual.searchParams.get("body")).toContain(
			"OpenAI, some/model & more",
		);
	});

	it("Should say that no model is set when there is none", () => {
		// Arrange & Act

		const actual = new URL(aiReportUrl(settings(null)));

		// Assert

		expect(actual.searchParams.get("body")).toContain(
			"OpenAI, no model set",
		);
	});
});
