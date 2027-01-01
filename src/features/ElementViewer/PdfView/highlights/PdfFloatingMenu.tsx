import { useCallback, useEffect, useMemo, useState } from "react";
import { addListener } from "@reduxjs/toolkit";
import { Transition } from "@mantine/core";
import { useStore } from "react-redux";
import { useNavigate } from "react-router";
import { useDocuments, useSelector } from "@embedpdf/react/runtime";
import { SelectionToken, useSelection } from "@embedpdf/react/selection";
import FloatingMenuBar, {
	FloatingMenuBarItem,
} from "../../../../components/FloatingMenuBar/FloatingMenuBar";
import {
	isFloatingMenuBarButton,
	UNPLACED_MENU_STYLE,
} from "../../../../components/FloatingMenuBar/floatingMenuBarItems";
import { htmlToLexicalJson } from "../../../../components/Editor/lexicalJsonConversion";
import { sanitizeHtml } from "../../../../utils/sanitizeHtml";
import {
	collectedPiecesCommitted,
	pieceCollected,
} from "../../../../stores/collectedPieces/collectedPiecesReducer";
import { selectCollectedPiecesOf } from "../../../../stores/collectedPieces/collectedPiecesSelectors";
import CollectedPiecesStrip from "../../components/CollectedPiecesStrip";
import { useElementCreatedNotification } from "../../hooks/useElementCreatedNotification";
import { piecePreview } from "../../utils/collectedPieces";
import { saveCollectedPieces } from "../../utils/collectedPiecesStorage";
import { centeredFloatingMenuPop } from "../../../../components/FloatingMenuBar/floatingMenuPop";
import { MOTION_DURATION_MS, MOTION_EASING } from "../../../../config/motion";
import {
	AppHotkeyItem,
	useAppHotkeys,
} from "../../../../commands/useAppHotkeys";
import useAppDispatch from "../../../../hooks/useAppDispatch";
import useAppSelector from "../../../../hooks/useAppSelector";
import { paths } from "../../../../paths";
import {
	createCardAction,
	createExtractAction,
} from "../../../../stores/elements/elementsActions";
import { RootState } from "../../../../stores/store";
import { selectSettings } from "../../../../stores/settings/settingsSelectors";
import {
	addAiContextSnippet,
	requestAiPrompt,
} from "../../../../stores/aiContext/aiContextReducer";
import { requestFocus } from "../../../../hooks/useFocusRequest";
import { CONVERT_SNIPPET_TO_CARDS_PROMPT } from "../../../Ai/utils/aiPrompts";
import {
	ADD_AI_CONTEXT_BUTTON,
	AI_CARDS_BUTTON,
	CLOZE_BUTTON,
	COLLECT_BUTTON,
	EXTRACT_BUTTON,
	NO_HIGHLIGHT_REASON,
	OPEN_HIGHLIGHT_BUTTON,
	PDF_CLOZE_TOOLTIP,
	REMOVE_HIGHLIGHT_BUTTON,
} from "../../utils/highlightFloatingMenuButtons";
import { clozeCardMeta } from "../../utils/clozeCardMeta";
import { elementsToTrash } from "../../utils/elementsToTrash";
import { usePdfTextLayouts } from "../core/pdfTextLayoutPlugin";
import { readClozePassage } from "./pdfClozePassage";
import {
	buildClozeCardDto,
	buildExtractDto,
	selectedTextToHtml,
} from "./pdfFloatingMenuContent";
import {
	buildHighlightAnnotations,
	CLOZE_HIGHLIGHT_COLOR,
	EXTRACT_HIGHLIGHT_COLOR,
	findFirstHighlightedElement,
	findHighlightsUnderSelection,
	PdfHighlightCustomData,
} from "./pdfHighlightAnnotations";
import { usePdfHighlights } from "./pdfHighlightsContext";
import {
	listSelectedPages,
	readSelectedTexts,
	SelectedPage,
	selectedLineRects,
} from "./pdfSelection";
import { PdfHighlightRemoval } from "./usePdfHighlightRemoval";

interface PdfFloatingMenuProps {
	learningAssetId: string;
	/** Whether the menu sits above the selection, so it grows out of the right edge. */
	above: boolean;
	/** How long to wait before showing, as the selection may still be changing; its shortcuts work meanwhile. */
	getOpenDelay: () => number;
	/** Called once the selection became an extract, cloze or collected piece, to move the read point there. */
	onPassageTaken: (lastPageIndex: number) => void;
	/** Asks to confirm a removal that would trash elements created from the highlights. */
	onConfirmRemoval: (removal: PdfHighlightRemoval) => void;
}

/** The actions on a settled text selection: extract, cloze, AI, and opening or removing a highlight under it. */
export default function PdfFloatingMenu({
	learningAssetId,
	above,
	getOpenDelay,
	onPassageTaken,
	onConfirmRemoval,
}: PdfFloatingMenuProps) {
	// Mounts with the selection, so it opens a frame later for Mantine's enter animation to play.
	const [opened, setOpened] = useState(false);
	useEffect(() => {
		const timeout = setTimeout(() => setOpened(true), getOpenDelay());
		return () => clearTimeout(timeout);
	}, [getOpenDelay]);
	const dispatch = useAppDispatch();
	const store = useStore<RootState>();
	const navigate = useNavigate();
	const notifyCreated = useElementCreatedNotification();
	const aiEnabled = useAppSelector(selectSettings)?.enableAi ?? false;
	const selection = useSelection();
	const documents = useDocuments();
	const textLayouts = usePdfTextLayouts();
	const { highlights, addHighlights, removeHighlights } = usePdfHighlights();
	const parent = useMemo(
		() => ({ type: "learningAsset" as const, id: learningAssetId }),
		[learningAssetId],
	);

	const selectedPages = useCallback(
		() => listSelectedPages(selection, documents),
		[selection, documents],
	);

	// Reference-stable until the selection changes, so this follows lines that land after the menu mounts.
	const snapshot = useSelector(SelectionToken, current =>
		current.getSnapshot(),
	);
	const highlightUnderSelection = useMemo(
		() =>
			findFirstHighlightedElement(
				highlights,
				selectedLineRects(selectedPages()),
			),
		// eslint-disable-next-line react-hooks/exhaustive-deps -- `snapshot` is what `selectedPages` reads.
		[highlights, selectedPages, snapshot],
	);

	const handleOpenHighlight = useCallback(() => {
		if (!highlightUnderSelection) return;
		void navigate(
			paths.element(
				highlightUnderSelection.elementType,
				highlightUnderSelection.elementId,
			),
		);
	}, [highlightUnderSelection, navigate]);

	const handleRemoveHighlight = useCallback(() => {
		const underSelection = new Set(
			findHighlightsUnderSelection(
				highlights,
				selectedLineRects(selectedPages()),
			),
		);
		if (underSelection.size === 0) return;
		// As in the editor, the element goes with every highlight made for it and for what's under it, on every page.
		const elements = new Map(
			highlights
				.filter(({ id }) => underSelection.has(id))
				.map(({ custom }) => [
					custom.elementId,
					{ type: custom.elementType, id: custom.elementId },
				]),
		);
		const { elementIds, allIds } = elementsToTrash(
			store.getState().elements.tree,
			Array.from(elements.values()),
		);
		const highlightIds = highlights
			.filter(
				({ custom: { elementId } }) =>
					elements.has(elementId) || allIds.has(elementId),
			)
			.map(({ id }) => id);
		// Nothing would be trashed, so there's nothing to confirm.
		if (elementIds.length === 0) {
			removeHighlights(highlightIds);
			return;
		}
		onConfirmRemoval({
			highlightIds,
			elementIds,
			underCount: allIds.size - elementIds.length,
		});
	}, [highlights, selectedPages, store, removeHighlights, onConfirmRemoval]);

	/** Attaches the selection to the AI chat, then sends `prompt` about it when given; without one, keeps the selection, as Collect does. */
	const sendSelectionToAi = useCallback(
		(prompt?: string) => {
			void readSelectedTexts(selection, selectedPages()).then(pages => {
				const text = pages.join(" ").trim();
				if (!text) return;
				dispatch(addAiContextSnippet(text));
				if (!prompt) return;
				dispatch(requestAiPrompt(prompt, parent));
				dispatch(requestFocus("aiChat"));
				selection.clear();
			});
		},
		[selection, selectedPages, dispatch, parent],
	);
	const handleAddAiContext = useCallback(
		() => sendSelectionToAi(),
		[sendSelectionToAi],
	);
	const handleAiCards = useCallback(
		() => sendSelectionToAi(CONVERT_SNIPPET_TO_CARDS_PROMPT),
		[sendSelectionToAi],
	);

	/** Highlights the selection as the element just created from it, then moves the read point, clears the selection and offers Undo. */
	const highlightCreatedElement = useCallback(
		(
			pages: SelectedPage[],
			elementId: string,
			kind: PdfHighlightCustomData["elementType"],
			color: string,
		) => {
			addHighlights(
				buildHighlightAnnotations(
					selectedLineRects(pages),
					elementId,
					kind,
					color,
				),
			);
			onPassageTaken(
				Math.max(...pages.map(({ pageIndex }) => pageIndex)),
			);
			selection.clear();
			notifyCreated({
				elementId: { type: kind, id: elementId },
				source: parent,
				message: kind === "card" ? "Cloze created" : "Extract created",
			});
		},
		[addHighlights, onPassageTaken, selection, notifyCreated, parent],
	);

	const handleCreateExtract = useCallback(() => {
		const pages = selectedPages();
		if (pages.length === 0) return;
		void readSelectedTexts(selection, pages).then(async texts => {
			const dto = buildExtractDto(texts, parent);
			if (!dto) return;
			// Awaited so the element exists before its highlight is saved pointing at it; a failure keeps the selection.
			if (!(await dispatch(createExtractAction(dto)))) return;
			highlightCreatedElement(
				pages,
				dto.id,
				"extract",
				EXTRACT_HIGHLIGHT_COLOR,
			);
		});
	}, [selectedPages, selection, parent, dispatch, highlightCreatedElement]);

	const handleCreateCloze = useCallback(() => {
		const pages = selectedPages();
		if (pages.length === 0) return;
		void readClozePassage(
			{ selection, documents, textLayouts },
			pages,
			highlights,
		).then(async passage => {
			const dto = buildClozeCardDto(
				passage.pages,
				clozeCardMeta(
					parent,
					passage.extractId,
					store.getState().elements.tree,
				),
			);
			if (!dto) return;
			// Awaited for the same reason as the extract's.
			if (!(await dispatch(createCardAction(dto)))) return;
			highlightCreatedElement(
				pages,
				dto.id,
				"card",
				CLOZE_HIGHLIGHT_COLOR,
			);
		});
	}, [
		selectedPages,
		selection,
		documents,
		textLayouts,
		highlights,
		store,
		parent,
		dispatch,
		highlightCreatedElement,
	]);

	// Keeps the selection, so the menu stays open with the new piece and Create at hand.
	const handleCollect = useCallback(() => {
		const pages = selectedPages();
		const regions = selectedLineRects(pages);
		if (regions.length === 0) return;
		void readSelectedTexts(selection, pages).then(texts => {
			const text = texts.join(" ").trim();
			if (!text) return;
			dispatch(
				pieceCollected(
					{
						id: crypto.randomUUID(),
						preview: piecePreview(text),
						content: htmlToLexicalJson(
							sanitizeHtml(selectedTextToHtml(texts)),
						),
						source: { kind: "pdf", regions },
					},
					parent,
				),
			);
			// Left while its text was read, the element is no longer saved by `useCollectedPieces`.
			saveCollectedPieces(
				parent,
				selectCollectedPiecesOf(store.getState(), parent),
			);
			onPassageTaken(
				Math.max(...pages.map(({ pageIndex }) => pageIndex)),
			);
		});
	}, [selectedPages, selection, parent, dispatch, store, onPassageTaken]);
	useEffect(
		() =>
			dispatch(
				addListener({
					actionCreator: collectedPiecesCommitted,
					effect: () => selection.clear(),
				}),
			),
		[dispatch, selection],
	);

	const items = useMemo<FloatingMenuBarItem[]>(
		() => [
			{ ...EXTRACT_BUTTON, onClick: handleCreateExtract },
			{ ...COLLECT_BUTTON, onClick: handleCollect },
			{
				...CLOZE_BUTTON,
				tooltip: PDF_CLOZE_TOOLTIP,
				onClick: handleCreateCloze,
			},
			...(aiEnabled
				? [
						{
							...ADD_AI_CONTEXT_BUTTON,
							onClick: handleAddAiContext,
						},
						{ ...AI_CARDS_BUTTON, onClick: handleAiCards },
					]
				: []),
			{ name: "create-highlight-divider", divider: true, row: 2 },
			{
				...OPEN_HIGHLIGHT_BUTTON,
				disabledReason: highlightUnderSelection
					? undefined
					: NO_HIGHLIGHT_REASON,
				onClick: handleOpenHighlight,
			},
			{
				...REMOVE_HIGHLIGHT_BUTTON,
				disabledReason: highlightUnderSelection
					? undefined
					: NO_HIGHLIGHT_REASON,
				onClick: handleRemoveHighlight,
			},
			{
				section: true,
				name: "collected-pieces",
				Content: CollectedPiecesStrip,
			},
		],
		[
			aiEnabled,
			handleAddAiContext,
			handleAiCards,
			handleCreateExtract,
			handleCreateCloze,
			handleCollect,
			highlightUnderSelection,
			handleOpenHighlight,
			handleRemoveHighlight,
		],
	);

	// This menu only mounts while text is selected, so its shortcuts can be global.
	useAppHotkeys(
		items.flatMap(item =>
			isFloatingMenuBarButton(item) &&
			item.shortcut &&
			item.onClick &&
			item.isVisible !== false &&
			!item.disabledReason
				? [[item.shortcut, item.onClick] satisfies AppHotkeyItem]
				: [],
		),
	);

	return (
		<Transition
			mounted={opened}
			transition={centeredFloatingMenuPop(above)}
			duration={MOTION_DURATION_MS}
			timingFunction={MOTION_EASING}>
			{transitionStyles => (
				<FloatingMenuBar
					items={items}
					layout="rows"
					above={above}
					style={{ ...UNPLACED_MENU_STYLE, ...transitionStyles }}
				/>
			)}
		</Transition>
	);
}
