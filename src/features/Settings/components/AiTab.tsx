import { useState } from "react";
import { Group, PasswordInput, Stack, Switch, TextInput } from "@mantine/core";
import useAppDispatch from "../../../hooks/useAppDispatch";
import useAppSelector from "../../../hooks/useAppSelector";
import { selectSettings } from "../../../stores/settings/settingsSelectors";
import { saveSettings } from "../../../stores/settings/settingsActions";
import { buildUpdateSettingsRequest } from "../../../api/settings/dto/updateSettingsRequestDto";
import { AI_PROVIDERS } from "../../../config/aiProviders";
import FieldLabel from "../../../components/FieldLabel/FieldLabel";
import AiProviderSelect from "./AiProviderSelect";
import ChatGptFields from "./ChatGptFields";
import LocalAppFields from "./LocalAppFields";
import FieldInfoIcon from "../../../components/FieldLabel/FieldInfoIcon";
import {
	AiProvider,
	AiProviderSettings,
} from "../../../api/settings/dto/settingsDto";

function AiTab() {
	const settings = useAppSelector(selectSettings);
	const dispatch = useAppDispatch();

	const [apiKey, setApiKey] = useState("");

	if (!settings) return null;

	const provider = settings.aiProvider;
	const providerInfo = AI_PROVIDERS[provider];
	const { apiKeyIsSet, modelName } = settings.aiProviders[provider];

	function handleEnableAiChange(checked: boolean) {
		void dispatch(
			saveSettings(buildUpdateSettingsRequest({ enableAi: checked })),
		);
	}

	function handleProviderChange(aiProvider: AiProvider) {
		void dispatch(saveSettings(buildUpdateSettingsRequest({ aiProvider })));
	}

	function handleProviderSettingsChange(change: Partial<AiProviderSettings>) {
		void dispatch(
			saveSettings(
				buildUpdateSettingsRequest({
					aiProviders: {
						[provider]: { modelName, ...change },
					},
				}),
			),
		);
	}

	function handleApiKeyBlur() {
		if (!apiKey) return;
		handleProviderSettingsChange({ apiKey });
		setApiKey("");
	}

	return (
		<Stack gap="lg" pt="md">
			<Group gap={4}>
				<Switch
					label="Enable AI"
					checked={settings.enableAi}
					onChange={e =>
						handleEnableAiChange(e.currentTarget.checked)
					}
				/>
				<FieldInfoIcon tooltip="Turns the AI features on. Disabling AI hides it everywhere in the app, including the chat panel and its commands." />
			</Group>

			{settings.enableAi && (
				<>
					<Stack gap="xs">
						<FieldLabel
							label="Provider"
							tooltip="Which service runs the AI models: one on a subscription you already have, or one you reach through its API. Point at one in the list to see what it needs."
						/>
						<AiProviderSelect
							value={provider}
							settings={settings.aiProviders}
							onChange={handleProviderChange}
						/>
					</Stack>

					{providerInfo.access === "account" ? (
						<ChatGptFields
							settings={settings.aiProviders[provider]}
							onModelChange={modelName =>
								handleProviderSettingsChange({ modelName })
							}
						/>
					) : provider === "claudeCode" ||
					  provider === "antigravity" ? (
						<LocalAppFields
							key={provider}
							app={provider}
							modelName={modelName}
							onModelChange={modelName =>
								handleProviderSettingsChange({ modelName })
							}
						/>
					) : (
						<Stack gap="xs">
							<FieldLabel
								label="Model name"
								tooltip="The model used for chat and other AI features. It must be available from the selected provider."
							/>
							<TextInput
								key={`model-${provider}`}
								placeholder={providerInfo.modelPlaceholder}
								defaultValue={modelName ?? ""}
								onBlur={e =>
									handleProviderSettingsChange({
										modelName:
											e.currentTarget.value || null,
									})
								}
							/>
						</Stack>
					)}

					{providerInfo.access === "apiKey" && (
						<Stack gap="xs">
							<FieldLabel
								label="API key"
								tooltip={`Your ${providerInfo.label} API key, used to authenticate requests. It's kept in a file on this device and never synced.`}
							/>
							<PasswordInput
								key={`api-key-${provider}`}
								placeholder={
									apiKeyIsSet
										? "API key is set"
										: `Enter your ${providerInfo.label} API key`
								}
								value={apiKey}
								onChange={e => setApiKey(e.currentTarget.value)}
								onBlur={handleApiKeyBlur}
							/>
						</Stack>
					)}
				</>
			)}
		</Stack>
	);
}

export default AiTab;
