import { useCallback, useEffect, useState } from "react";
import {
	Alert,
	Anchor,
	Badge,
	Button,
	Code,
	Group,
	Select,
	Stack,
	Text,
} from "@mantine/core";
import { upperFirst } from "@mantine/hooks";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
	getLocalAppStatus,
	listLocalAppModels,
} from "../../../api/aiIntegration/api/aiApi";
import AiModelDto from "../../../api/aiIntegration/dto/aiModelDto";
import LocalAppStatusDto, {
	LocalApp,
} from "../../../api/aiIntegration/dto/localAppStatusDto";
import FieldLabel from "../../../components/FieldLabel/FieldLabel";
import { AI_PROVIDERS } from "../../../config/aiProviders";
import { ErrorIcon, SuccessIcon } from "../../../config/icons";
import useApi from "../../../hooks/useApi";
import { formatTime } from "../../../utils/formatDate";

interface AppInfo {
	setupUrl: string;
	/** What starts it in a terminal. */
	command: string;
	/** What its answers are charged to. */
	account: string;
	/** What to pick from until it says which models it has. */
	fallbackModels: AiModelDto[];
	/** What it runs on, when it's signed in. */
	planText: (plan: string | null) => string;
}

const APPS: Record<LocalApp, AppInfo> = {
	claudeCode: {
		setupUrl: "https://code.claude.com/docs/en/setup",
		command: "claude",
		account: "Claude plan",
		fallbackModels: [
			{ id: "opus", name: "Opus" },
			{ id: "sonnet", name: "Sonnet" },
			{ id: "fable", name: "Fable" },
			{ id: "haiku", name: "Haiku" },
		],
		planText: plan =>
			plan
				? `Using your Claude ${upperFirst(plan)} plan.`
				: "Not on a Claude plan, so what you use may be billed.",
	},
	antigravity: {
		setupUrl: "https://antigravity.google/docs/install/",
		command: "agy",
		account: "Google account",
		fallbackModels: [{ id: "default", name: "As set in Antigravity" }],
		planText: () => "Using your Google account.",
	},
};

function statusText(
	app: LocalApp,
	{ isInstalled, isSignedIn, plan }: LocalAppStatusDto,
) {
	const { label } = AI_PROVIDERS[app];
	const { command, planText } = APPS[app];
	if (!isInstalled) return `${label} isn't installed on this computer.`;
	if (!isSignedIn)
		return `${label} isn't signed in. Run ${command} in a terminal and sign in there.`;
	return planText(plan);
}

interface LocalAppFieldsProps {
	app: LocalApp;
	modelName: string | null;
	onModelChange: (modelName: string) => void;
}

/** Whether an AI app on this computer is ready, and which model it answers with. */
function LocalAppFields({
	app,
	modelName,
	onModelChange,
}: LocalAppFieldsProps) {
	const { label } = AI_PROVIDERS[app];
	const { setupUrl, command, account, fallbackModels } = APPS[app];
	const { callApi, isSendingRequest, errorMessage, clearErrorMessage } =
		useApi();
	const [status, setStatus] = useState<LocalAppStatusDto | null>(null);
	const [checkedAt, setCheckedAt] = useState<Date | null>(null);
	const [models, setModels] = useState(fallbackModels);

	const check = useCallback(async () => {
		await callApi(async () => {
			const status = await getLocalAppStatus(app);
			setStatus(status);
			// It answers without the list too, so failing to get it isn't an error.
			if (status.isInstalled)
				setModels(
					await listLocalAppModels(app).catch(() => fallbackModels),
				);
			clearErrorMessage();
		});
	}, [app, callApi, clearErrorMessage, fallbackModels]);

	useEffect(() => {
		void check();
	}, [check]);

	const isReady = !!status?.isSignedIn && !errorMessage;

	// The saved model stays shown when the app no longer lists it.
	const modelOptions = models.map(({ id, name }) => ({
		value: id,
		label: name,
	}));
	if (modelName && !models.some(({ id }) => id === modelName))
		modelOptions.unshift({
			value: modelName,
			label: upperFirst(modelName),
		});

	return (
		<>
			<Text size="sm" c="dimmed">
				Amber runs {label} in the background and shows its answers here,
				using your {account}. You need its command-line app (
				<Code>{command}</Code>) installed on this computer and signed
				in. It gets only Amber’s own tools, so it can’t change your
				files.
			</Text>

			<Stack gap="xs">
				<FieldLabel
					label="Status"
					tooltip={`Whether ${label} is installed and signed in. You sign in in ${label}, never here.`}
				/>
				<Group justify="space-between" wrap="nowrap">
					<Group gap="xs" wrap="nowrap">
						{status && !errorMessage && (
							<Badge
								color={isReady ? "green" : "gray"}
								variant="light"
								style={{ flexShrink: 0 }}>
								{isReady ? "Ready" : "Not ready"}
							</Badge>
						)}
						<Text size="sm">
							{status
								? statusText(app, status)
								: !errorMessage && `Checking ${label}…`}{" "}
							{status && !status.isInstalled && (
								<Anchor
									component="button"
									type="button"
									size="sm"
									onClick={() => void openUrl(setupUrl)}>
									How to install it
								</Anchor>
							)}
						</Text>
					</Group>
					<Button
						variant="default"
						style={{ flexShrink: 0 }}
						loading={isSendingRequest}
						onClick={() =>
							void check().then(() => setCheckedAt(new Date()))
						}>
						Check again
					</Button>
				</Group>
				{(checkedAt ?? errorMessage) && (
					<Alert
						color={isReady ? "green" : "red"}
						icon={isReady ? <SuccessIcon /> : <ErrorIcon />}
						title={
							isReady
								? `${label} is ready`
								: `${label} isn’t ready`
						}>
						{errorMessage && <Text size="sm">{errorMessage}</Text>}
						{checkedAt && (
							<Text size="xs" c="dimmed">
								Checked at {formatTime(checkedAt)}
							</Text>
						)}
					</Alert>
				)}
			</Stack>

			<Stack gap="xs">
				<FieldLabel
					label="Model"
					tooltip="The model used for chat and other AI features. Larger models use up your plan faster, and your plan decides which ones you can use."
				/>
				<Select
					aria-label="Model"
					placeholder={AI_PROVIDERS[app].modelPlaceholder}
					value={modelName}
					onChange={value => value && onModelChange(value)}
					data={modelOptions}
					allowDeselect={false}
				/>
			</Stack>
		</>
	);
}

export default LocalAppFields;
