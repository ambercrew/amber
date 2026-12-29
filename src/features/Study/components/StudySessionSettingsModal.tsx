import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import {
	Alert,
	Button,
	Box,
	Divider,
	Slider,
	Stack,
	Text,
} from "@mantine/core";
import { useLocalStorage } from "@mantine/hooks";
import AppModal from "../../../components/AppModal/AppModal";
import ModalActions from "../../../components/AppModal/ModalActions";
import useApi from "../../../hooks/useApi";
import {
	getCardsPerReading,
	getFuzzFactor,
	setCardsPerReading,
	setFuzzFactor,
} from "../../../api/study/api/studyApi";
import useAppDispatch from "../../../hooks/useAppDispatch";
import useAppSelector from "../../../hooks/useAppSelector";
import { closeStudySessionSettingsModal } from "../../../stores/app/appReducer";
import { selectIsStudySessionSettingsModalOpened } from "../../../stores/app/appSelectors";
import { STUDY_SESSION_SETTINGS_CHANGED } from "../../../types/events/studySessionSettingsChangedEvent";
import { useSavedQueryList } from "../../../hooks/useSavedQueryList";
import { StudyScopeDto } from "../../../api/study/dto/studyScopeDto";
import { changeSessionSettingsAction } from "../../../stores/study/studyActions";
import {
	selectDaysAhead,
	selectStudyScope,
	selectStudyStatus,
} from "../../../stores/study/studySelectors";
import ApplySessionSettingsButton from "./ApplySessionSettingsButton";
import ReadingMixSettings from "./ReadingMixSettings";
import SessionSetting from "./SessionSetting";
import StudyAheadSettings from "./StudyAheadSettings";
import StudyScopeSettings from "./StudyScopeSettings";
import { useRecentCustomQueries } from "../../../components/QueryPicker/useRecentCustomQueries";

const DEFAULT_CARDS_PER_READING = 5;
/** The backend's own, in `FuzzFactorConfiguration`. */
const DEFAULT_FUZZ_FACTOR = 10;

function StudySessionSettingsModal() {
	const opened = useAppSelector(selectIsStudySessionSettingsModalOpened);
	const dispatch = useAppDispatch();
	const navigate = useNavigate();

	const studyScope = useAppSelector(selectStudyScope);
	const daysAhead = useAppSelector(selectDaysAhead);
	const isStudying = useAppSelector(selectStudyStatus) === "studying";
	const { remember } = useRecentCustomQueries();
	const {
		callApi: callLoadApi,
		errorMessage: loadError,
		clearErrorMessage: clearLoadError,
	} = useApi();
	const {
		callApi: callApplyApi,
		errorMessage: applyError,
		isSendingRequest: isApplying,
		clearErrorMessage: clearApplyError,
	} = useApi();

	const [fuzzFactor, setLocalFuzzFactor] = useState<number | null>(null);
	// The setting itself has no number while priority decides, so the last one is kept on this device.
	const [lastCards, setLastCards] = useLocalStorage({
		key: "study.cardsPerReading",
		defaultValue: DEFAULT_CARDS_PER_READING,
	});
	const [isMixed, setIsMixed] = useState(false);
	const [cards, setCards] = useState(DEFAULT_CARDS_PER_READING);
	const cardsPerReading = isMixed ? cards : null;
	const [saved, setSaved] = useState<{
		fuzzFactor: number;
		cardsPerReading: number | null;
	} | null>(null);
	// Edited here and only committed on Apply, like the fuzz factor.
	const [scopeDraft, setScopeDraft] = useState<StudyScopeDto | null>(null);
	const [aheadDraft, setAheadDraft] = useState(daysAhead);
	const { savedQueries } = useSavedQueryList();

	useEffect(() => {
		if (!opened) return;
		clearLoadError();
		clearApplyError();
		void callLoadApi(async () => {
			const [fuzzFactor, cardsPerReading] = await Promise.all([
				getFuzzFactor(),
				getCardsPerReading(),
			]);
			setSaved({ fuzzFactor, cardsPerReading });
			setLocalFuzzFactor(fuzzFactor);
			setIsMixed(cardsPerReading !== null);
			setCards(cardsPerReading ?? lastCards);
			setScopeDraft(studyScope);
			setAheadDraft(daysAhead);
		});
		// The drafts start from the settings at the moment the modal opens.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [opened]);

	function handleClose() {
		dispatch(closeStudySessionSettingsModal());
	}

	const isDefault =
		scopeDraft === null &&
		aheadDraft === null &&
		!isMixed &&
		cards === DEFAULT_CARDS_PER_READING &&
		fuzzFactor === DEFAULT_FUZZ_FACTOR;

	function handleReset() {
		setScopeDraft(null);
		setAheadDraft(null);
		setIsMixed(false);
		setCards(DEFAULT_CARDS_PER_READING);
		setLocalFuzzFactor(DEFAULT_FUZZ_FACTOR);
	}

	function handleApply() {
		if (fuzzFactor === null) return;
		// A query without filters matches everything, so store it as no scope.
		const scope =
			scopeDraft?.type === "custom" && scopeDraft.filters.length === 0
				? null
				: scopeDraft;
		setLastCards(cards);
		// Applying the same settings leaves a running session's queue as it is.
		if (
			fuzzFactor === saved?.fuzzFactor &&
			cardsPerReading === saved?.cardsPerReading &&
			scope === studyScope &&
			aheadDraft === daysAhead
		) {
			handleClose();
			return;
		}
		void callApplyApi(async () => {
			// Unknown until it's done, as one that fails may have saved some.
			setSaved(null);
			await setFuzzFactor(fuzzFactor);
			await setCardsPerReading(cardsPerReading);
			await dispatch(
				changeSessionSettingsAction(scope, aheadDraft, navigate),
			);
			if (scope?.type === "custom") remember(scope.filters);
			window.dispatchEvent(new Event(STUDY_SESSION_SETTINGS_CHANGED));
			handleClose();
		});
	}

	return (
		<AppModal
			opened={opened}
			onClose={handleClose}
			title="Study session settings"
			size="lg"
			fullScreenOnSmallScreen>
			{loadError ? (
				<Alert color="red" title="Couldn't load the settings">
					{loadError}
				</Alert>
			) : fuzzFactor === null ? (
				<Text size="sm" c="dimmed">
					Loading…
				</Text>
			) : (
				<Stack gap="lg" flex={1} mih={0}>
					{/* Scrolls by itself on a small screen, so the buttons stay at the bottom; as wide as the modal, or it cuts off the slider's handle. */}
					<Box
						flex={1}
						mih={0}
						mx="-md"
						px="md"
						style={{ overflowY: "auto" }}>
						<Stack gap="lg">
							<StudyScopeSettings
								value={scopeDraft}
								onChange={setScopeDraft}
								savedQueries={savedQueries}
							/>
							<Divider />
							<StudyAheadSettings
								value={aheadDraft}
								onChange={setAheadDraft}
								isStudying={isStudying}
							/>
							<Divider />
							<ReadingMixSettings
								isMixed={isMixed}
								cards={cards}
								onChange={(isMixed, cards) => {
									setIsMixed(isMixed);
									setCards(cards);
								}}
							/>
							<Divider />
							<SessionSetting
								label="Degree of randomization"
								description="0% keeps to priority, 100% shuffles everything."
								value={`${fuzzFactor}%`}>
								<Slider
									value={fuzzFactor}
									onChange={setLocalFuzzFactor}
									min={0}
									max={100}
									label={null}
									thumbLabel="Degree of randomization"
								/>
							</SessionSetting>
						</Stack>
					</Box>
					{applyError && (
						<Alert color="red" title="Couldn't apply the settings">
							{applyError}
						</Alert>
					)}
					<ModalActions
						start={
							<Button
								variant="subtle"
								color="gray"
								disabled={isDefault}
								onClick={handleReset}>
								Reset to defaults
							</Button>
						}>
						<Button variant="default" onClick={handleClose}>
							Cancel
						</Button>
						<ApplySessionSettingsButton
							studyScope={scopeDraft}
							daysAhead={aheadDraft}
							loading={isApplying}
							onClick={handleApply}
						/>
					</ModalActions>
				</Stack>
			)}
		</AppModal>
	);
}

export default StudySessionSettingsModal;
