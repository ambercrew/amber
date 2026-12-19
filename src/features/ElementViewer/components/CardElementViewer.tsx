import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Alert, Button, Container, Stack, Text } from "@mantine/core";
import { InformationIcon } from "../../../config/icons";
import {
	defaultGlobalSyncEventManager,
	ListenerType,
} from "../../../managers/syncEventManager";
import { SAVE_FAILED } from "../utils/saveOpenEditors";
import ContentOriginPanel from "./ContentOriginPanel";
import CardContentView from "../cardTypes/CardContentView";
import { CARD_EDITORS, CARD_SEQS } from "../cardTypes/cardViewProps";
import {
	CardContent,
	cardDocuments,
} from "../../../types/elements/cardContent";
import { CardResponseDto } from "../../../api/elements/dto/anyElementDto";
import { FloatingMenuItem } from "../../../components/Editor/plugins/FloatingMenuPlugin";
import { HighlightCreatedPayload } from "../../../components/Editor/plugins/HighlightPlugin/highlightCommands";
import useApi from "../../../hooks/useApi";
import useAppSelector from "../../../hooks/useAppSelector";
import {
	selectStudyCardPhase,
	selectStudySessionElement,
} from "../../../stores/study/studySelectors";
import { isSameElement } from "../../../utils/elementKey";
import { ElementId } from "../../../types/elements/elementId";
import CollectedPiecesOverlay from "../collect/CollectedPiecesOverlay";
import { useElementCollect } from "../collect/useElementCollect";
import { useIsCardSyncedFromAnki } from "../hooks/useIsCardSyncedFromAnki";
import { useLineWidthContainerProps } from "../../../hooks/useLineWidthContainerProps";

interface CardElementViewerProps {
	elementId: ElementId;
	card: CardResponseDto;
	buttons: FloatingMenuItem[];
	onChange: (content: CardContent) => Promise<void>;
	onHighlightCreated?: (payload: HighlightCreatedPayload) => void;
}

/** Keyed by its card, reloads and type changes, as its editors only read their content on mount. */
export default function CardElementViewer({
	elementId,
	card,
	buttons,
	onChange,
	onHighlightCreated,
}: CardElementViewerProps) {
	const sessionElement = useAppSelector(selectStudySessionElement);
	const cardPhase = useAppSelector(selectStudyCardPhase);
	// Only the card being reviewed hides its answer, not one opened mid-session.
	const inReview =
		sessionElement !== null && isSameElement(sessionElement, elementId);
	const answerHidden = inReview && cardPhase === "question";
	const fromAnki = useIsCardSyncedFromAnki(elementId.id);

	const collect = useElementCollect(elementId.id, CARD_SEQS);

	const [content, setContent] = useState(card.content);
	// Kept here, as showing the answer unmounts the editor that was saving.
	const { callApi, errorMessage, clearErrorMessage, isSendingRequest } =
		useApi();
	// Both editors may save in the same tick as they unmount, each needing the other's latest.
	const latestContent = useRef(content);
	const saving = useRef<Promise<unknown>>(Promise.resolve());
	const saveFailed = useRef(false);
	// Only the latest save clears a failure: an older one succeeding doesn't hold the newest content.
	const latestRun = useRef(0);
	const save = async (change: Partial<CardContent>) => {
		latestContent.current = {
			...latestContent.current,
			...change,
		} as CardContent;
		setContent(latestContent.current);
		const runId = ++latestRun.current;
		const run = callApi(async () => {
			const saved = latestContent.current;
			saveFailed.current = true;
			await onChange(saved);
			const [main, other] = cardDocuments(saved);
			collect.onEditorSaved(CARD_EDITORS.main.seq, main);
			collect.onEditorSaved(CARD_EDITORS.other.seq, other);
			if (runId !== latestRun.current) return;
			saveFailed.current = false;
			clearErrorMessage();
		});
		saving.current = Promise.all([saving.current, run]);
		await run;
	};
	// Waits for saves under way, and tries a failed one again, before a sync or a type change reads the card.
	const finishSaving = useEffectEvent(async () => {
		await saving.current;
		if (saveFailed.current) await save({});
		return saveFailed.current ? SAVE_FAILED : false;
	});
	useEffect(() => {
		const listener = () => finishSaving();
		defaultGlobalSyncEventManager.addListener(
			ListenerType.PreSyncStart,
			listener,
		);
		return () =>
			defaultGlobalSyncEventManager.removeListener(
				ListenerType.PreSyncStart,
				listener,
			);
	}, []);
	const containerProps = useLineWidthContainerProps();

	return (
		<Container {...containerProps} py="lg">
			<CollectedPiecesOverlay ranges={collect.ranges} />
			<Stack gap="xl">
				{fromAnki && !inReview && (
					<Alert variant="light" icon={<InformationIcon />} p="xs">
						<Text size="sm">
							Imported from Anki. Edit this card in Anki: changes
							made here are replaced when its note changes there.
						</Text>
					</Alert>
				)}
				{errorMessage && (
					<Alert color="red" title="Couldn't save the card">
						<Stack gap="xs" align="flex-start">
							<Text size="sm">{errorMessage}</Text>
							<Button
								variant="default"
								size="compact-sm"
								loading={isSendingRequest}
								onClick={() => void save({})}>
								Try again
							</Button>
						</Stack>
					</Alert>
				)}
				<CardContentView
					content={content}
					onChange={save}
					answerHidden={answerHidden}
					buttons={buttons}
					collect={collect}
					onHighlightCreated={onHighlightCreated}
				/>
			</Stack>
			<ContentOriginPanel meta={card.meta} />
		</Container>
	);
}
