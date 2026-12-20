import { useEffect, useState } from "react";
import { Button, Center, Loader, Paper, Stack, Text } from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import {
	previewLearningAssetParts,
	splitLearningAsset,
} from "../../../api/elements/api/elementsApi";
import { LearningAssetPartsPreviewResponseDto } from "../../../api/elements/dto/learningAssetPartsPreviewDto";
import AppModal from "../../../components/AppModal/AppModal";
import ModalActions from "../../../components/AppModal/ModalActions";
import useApi from "../../../hooks/useApi";
import useAppDispatch from "../../../hooks/useAppDispatch";
import useAppSelector from "../../../hooks/useAppSelector";
import { requestTreeReveal } from "../../../hooks/useTreeRevealRequest";
import { closeSplitIntoPartsModal } from "../../../stores/app/appReducer";
import { selectIsSplitIntoPartsModalOpened } from "../../../stores/app/appSelectors";
import { selectCurrentElement } from "../../../stores/elements/elementsSelectors";
import { LearningAssetPartSettings } from "../../../types/elements/learningAssetPartSettings";
import { ReadingPosition } from "../../../types/elements/readingPosition";
import { countNoun } from "../../../utils/countNoun";
import { saveOpenEditors } from "../../ElementViewer/utils/saveOpenEditors";
import { partKeyOf } from "../utils/partKeyOf";
import PartList from "./PartList";
import PartSettingsFields from "./PartSettingsFields";

const PREVIEW_DELAY_IN_MILLISECONDS = 200;
const NO_KEYS: ReadonlySet<string> = new Set();

interface PreviewRequest {
	/** `null` for the asset's defaults. */
	settings: LearningAssetPartSettings | null;
	joined: ReadingPosition[];
}

const DEFAULT_REQUEST: PreviewRequest = { settings: null, joined: [] };

interface PartsFormProps {
	learningAssetId: string;
	request: PreviewRequest;
	/** The last preview that arrived, which may answer an earlier request. */
	preview: LearningAssetPartsPreviewResponseDto;
	isPreviewCurrent: boolean;
	previewError: string | null;
	onRequestChange: (request: PreviewRequest) => void;
	onClose: () => void;
}

function PartsForm({
	learningAssetId,
	request,
	preview,
	isPreviewCurrent,
	previewError,
	onRequestChange,
	onClose,
}: PartsFormProps) {
	const dispatch = useAppDispatch();
	const { callApi, isSendingRequest, errorMessage, clearErrorMessage } =
		useApi();
	const [excludedKeys, setExcludedKeys] = useState(NO_KEYS);

	const { parts, headingLevels, hasHorizontalRules } = preview;
	const settings = request.settings ?? preview.settings;
	const { joined } = request;
	const chosen = parts.filter(part => !excludedKeys.has(partKeyOf(part)));
	const error = errorMessage ?? previewError;

	// Other settings give other parts, so what was done to the old ones no longer applies.
	function changeSettings(changes: Partial<LearningAssetPartSettings>) {
		onRequestChange({ settings: { ...settings, ...changes }, joined: [] });
		setExcludedKeys(NO_KEYS);
	}

	function handleSplit() {
		clearErrorMessage();
		void callApi(async () => {
			const requested = chosen.map(({ start }) => ({
				id: crypto.randomUUID(),
				start,
			}));
			await splitLearningAsset({
				learningAssetId,
				settings,
				joined,
				parts: requested,
			});
			dispatch(requestTreeReveal(requested[0].id));
			notifications.show({
				message: `Created ${countNoun(requested.length, "part")}.`,
			});
			onClose();
		});
	}

	return (
		<Stack gap="md" flex={1}>
			<Text size="sm" c="dimmed">
				Each part becomes a learning asset under this one, which stays
				whole and is marked finished.
			</Text>
			<PartSettingsFields
				settings={settings}
				headingLevels={headingLevels}
				hasHorizontalRules={hasHorizontalRules}
				onChange={changeSettings}
			/>
			{/* One part left by joining keeps the list, where the joins are undone. */}
			{parts.length > 1 || joined.length > 0 ? (
				<PartList
					parts={parts}
					excludedKeys={excludedKeys}
					onExcludedKeysChange={setExcludedKeys}
					onJoin={part =>
						onRequestChange({
							settings,
							joined: [...joined, part.start],
						})
					}
					onSeparate={part =>
						onRequestChange({
							settings,
							joined: joined.filter(
								start =>
									partKeyOf({ start }) !== partKeyOf(part),
							),
						})
					}
				/>
			) : (
				<Paper withBorder p="md">
					<Text size="sm" c="dimmed" ta="center">
						These settings give only one part. Add headings to the
						text, or type /line in it to put a horizontal line where
						a part should start.
					</Text>
				</Paper>
			)}
			{error && (
				<Text size="sm" c="red">
					{error}
				</Text>
			)}
			<ModalActions>
				<Button variant="default" onClick={onClose}>
					Cancel
				</Button>
				<Button
					disabled={
						!isPreviewCurrent ||
						parts.length < 2 ||
						chosen.length === 0
					}
					loading={isSendingRequest}
					onClick={handleSplit}>
					{parts.length > 1
						? `Create ${countNoun(chosen.length, "part")}`
						: "Create parts"}
				</Button>
			</ModalActions>
		</Stack>
	);
}

interface SplitIntoPartsBodyProps {
	learningAssetId: string;
	onClose: () => void;
}

function SplitIntoPartsBody({
	learningAssetId,
	onClose,
}: SplitIntoPartsBodyProps) {
	const { callApi, errorMessage, clearErrorMessage } = useApi();
	const [request, setRequest] = useState(DEFAULT_REQUEST);
	// The word minimum is typed, and each preview reads the whole text.
	const [debouncedRequest] = useDebouncedValue(
		request,
		PREVIEW_DELAY_IN_MILLISECONDS,
	);
	const [shown, setShown] = useState<{
		request: PreviewRequest;
		preview: LearningAssetPartsPreviewResponseDto;
	} | null>(null);

	useEffect(() => {
		let cancelled = false;
		void callApi(async () => {
			// The parts are cut from the stored text.
			if (debouncedRequest === DEFAULT_REQUEST) await saveOpenEditors();
			const preview = await previewLearningAssetParts({
				learningAssetId,
				...debouncedRequest,
			});
			if (cancelled) return;
			clearErrorMessage();
			setShown({ request: debouncedRequest, preview });
		});
		return () => {
			cancelled = true;
		};
	}, [callApi, clearErrorMessage, debouncedRequest, learningAssetId]);

	if (shown)
		return (
			<PartsForm
				learningAssetId={learningAssetId}
				request={request}
				preview={shown.preview}
				isPreviewCurrent={shown.request === request}
				previewError={errorMessage}
				onRequestChange={setRequest}
				onClose={onClose}
			/>
		);
	return errorMessage ? (
		<Text size="sm" c="red">
			{errorMessage}
		</Text>
	) : (
		<Center py="md">
			<Loader size="sm" />
		</Center>
	);
}

/** Splits the open learning asset into parts, each a learning asset of its own. */
function SplitIntoPartsModal() {
	const opened = useAppSelector(selectIsSplitIntoPartsModalOpened);
	const currentElement = useAppSelector(selectCurrentElement);
	const dispatch = useAppDispatch();
	const onClose = () => dispatch(closeSplitIntoPartsModal());

	return (
		<AppModal
			opened={opened}
			onClose={onClose}
			title="Split into parts"
			size="lg"
			fullScreenOnSmallScreen>
			{currentElement?.type === "learningAsset" && (
				<SplitIntoPartsBody
					key={currentElement.data.meta.elementId.id}
					learningAssetId={currentElement.data.meta.elementId.id}
					onClose={onClose}
				/>
			)}
		</AppModal>
	);
}

export default SplitIntoPartsModal;
