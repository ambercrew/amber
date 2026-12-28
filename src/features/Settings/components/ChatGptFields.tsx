import { useCallback, useEffect, useState } from "react";
import {
	Alert,
	Button,
	Group,
	Loader,
	Select,
	Stack,
	Text,
} from "@mantine/core";
import {
	cancelChatGptSignIn,
	listChatGptModels,
	signInToChatGpt,
	signOutOfChatGpt,
} from "../../../api/aiIntegration/api/aiApi";
import AiModelDto from "../../../api/aiIntegration/dto/aiModelDto";
import { AiProviderSettingsDto } from "../../../api/settings/dto/settingsDto";
import FieldLabel from "../../../components/FieldLabel/FieldLabel";
import { AI_PROVIDERS } from "../../../config/aiProviders";
import { ChatGptIcon, ErrorIcon } from "../../../config/icons";
import useApi from "../../../hooks/useApi";
import useAppDispatch from "../../../hooks/useAppDispatch";
import { loadSettings } from "../../../stores/settings/settingsActions";

interface ChatGptFieldsProps {
	settings: AiProviderSettingsDto;
	onModelChange: (modelName: string) => void;
}

/** The account whose ChatGPT plan the AI runs on, and which of its models. */
function ChatGptFields({ settings, onModelChange }: ChatGptFieldsProps) {
	const { account, modelName } = settings;
	const isSignedIn = !!account;
	const dispatch = useAppDispatch();
	const accountApi = useApi();
	const {
		callApi: callModelsApi,
		clearErrorMessage: clearModelsError,
		...modelsApi
	} = useApi();
	const [models, setModels] = useState<AiModelDto[]>([]);

	const loadModels = useCallback(async () => {
		clearModelsError();
		await callModelsApi(async () => {
			try {
				setModels(await listChatGptModels());
			} catch (error) {
				// ChatGPT may have ended the sign-in, and then the account is signed out here too.
				await dispatch(loadSettings());
				throw error;
			}
		});
	}, [callModelsApi, clearModelsError, dispatch]);

	useEffect(() => {
		if (isSignedIn) void loadModels();
	}, [isSignedIn, loadModels]);

	async function changeAccount(change: () => Promise<void>) {
		accountApi.clearErrorMessage();
		clearModelsError();
		// Also after an error, as signing out can work here without reaching ChatGPT.
		await accountApi.callApi(change, async () => {
			await dispatch(loadSettings());
		});
	}

	// The saved model stays shown while the list loads, or when it can't.
	const modelOptions = models.map(({ id, name }) => ({
		value: id,
		label: name,
	}));
	if (modelName && !models.some(({ id }) => id === modelName))
		modelOptions.unshift({ value: modelName, label: modelName });

	const errorMessage = accountApi.errorMessage ?? modelsApi.errorMessage;

	return (
		<>
			<Stack gap="xs">
				<FieldLabel
					label="Account"
					tooltip="The ChatGPT account whose plan the AI uses. You sign in on ChatGPT's own page, so Amber never sees your password. To use another account, sign out first."
				/>
				{isSignedIn ? (
					<>
						<Group justify="space-between" wrap="nowrap">
							<Text size="sm" truncate>
								{account.email ?? "Signed in to ChatGPT"}
							</Text>
							<Button
								variant="default"
								style={{ flexShrink: 0 }}
								loading={accountApi.isSendingRequest}
								onClick={() =>
									void changeAccount(signOutOfChatGpt)
								}>
								Sign out
							</Button>
						</Group>
						<Text size="sm" c="dimmed">
							Using your ChatGPT plan.
						</Text>
					</>
				) : (
					<Button
						variant="default"
						leftSection={<ChatGptIcon />}
						loading={accountApi.isSendingRequest}
						onClick={() => void changeAccount(signInToChatGpt)}
						style={{ alignSelf: "flex-start" }}>
						Continue with ChatGPT
					</Button>
				)}
				{accountApi.isSendingRequest && !isSignedIn && (
					<Group gap="xs">
						<Text size="sm" c="dimmed">
							Finish signing in in your browser.
						</Text>
						<Button
							variant="subtle"
							color="gray"
							size="xs"
							onClick={() => void cancelChatGptSignIn()}>
							Cancel
						</Button>
					</Group>
				)}
				{errorMessage && (
					<Alert color="red" icon={<ErrorIcon />}>
						{errorMessage}
						{isSignedIn && modelsApi.errorMessage && (
							<Button
								variant="default"
								size="xs"
								display="block"
								mt="xs"
								onClick={() => void loadModels()}>
								Try again
							</Button>
						)}
					</Alert>
				)}
			</Stack>

			{isSignedIn && (
				<Stack gap="xs">
					<FieldLabel
						label="Model"
						tooltip="The model used for chat and other AI features. Your ChatGPT plan decides which ones you can pick."
					/>
					<Select
						aria-label="Model"
						placeholder={AI_PROVIDERS.chatGpt.modelPlaceholder}
						value={modelName}
						onChange={value => value && onModelChange(value)}
						data={modelOptions}
						rightSection={
							modelsApi.isSendingRequest ? (
								<Loader size="xs" />
							) : undefined
						}
						allowDeselect={false}
					/>
				</Stack>
			)}
		</>
	);
}

export default ChatGptFields;
