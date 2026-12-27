import SettingsDto from "../../../api/settings/dto/settingsDto";
import { AI_PROVIDERS } from "../../../config/aiProviders";
import { NEW_ISSUE_URL } from "../../../config/constants";

/**
 * A new GitHub issue about something the AI wrote. The answer isn't filled in, as issues are public and
 * it can quote the user's library.
 */
export function aiReportUrl({ aiProvider, aiProviders }: SettingsDto): string {
	const body = `**What did the AI write?**
<!-- Paste the part this is about. Issues are public, so leave out anything private. -->


**What's wrong with it?**
<!-- For example: offensive, dangerous or misleading -->


**AI provider and model**
${AI_PROVIDERS[aiProvider].label}, ${aiProviders[aiProvider].modelName ?? "no model set"}
`;
	const params = new URLSearchParams({ title: "AI answer: ", body });
	return `${NEW_ISSUE_URL}?${params}`;
}
