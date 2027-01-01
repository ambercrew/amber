import { Ref, useEffect, useRef, useState } from "react";
import { addListener } from "@reduxjs/toolkit";
import { Transition } from "@mantine/core";
import { useMounted } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import { AnchorTarget } from "@embedpdf/react/anchored";
import { useDocuments } from "@embedpdf/react/runtime";
import {
	useInteraction,
	useInteractionState,
} from "@embedpdf/react/interaction";
import {
	SNAPSHOT_TOOL,
	SnapshotMenu,
	useSnapshot,
} from "@embedpdf/react/render";
import {
	AppHotkeyItem,
	useAppHotkeys,
} from "../../../../commands/useAppHotkeys";
import FloatingMenuBar from "../../../../components/FloatingMenuBar/FloatingMenuBar";
import { UNPLACED_MENU_STYLE } from "../../../../components/FloatingMenuBar/floatingMenuBarItems";
import { centeredFloatingMenuPop } from "../../../../components/FloatingMenuBar/floatingMenuPop";
import { MOTION_DURATION_MS, MOTION_EASING } from "../../../../config/motion";
import { htmlToLexicalJson } from "../../../../components/Editor/lexicalJsonConversion";
import {
	ADD_TO_AI_CONTEXT_SHORTCUT,
	COLLECT_SELECTION_SHORTCUT,
	CREATE_EXTRACT_SHORTCUT,
} from "../../../../config/shortcuts";
import useAppDispatch from "../../../../hooks/useAppDispatch";
import useAppSelector from "../../../../hooks/useAppSelector";
import { attachAiPictureAction } from "../../../../stores/aiContext/aiContextActions";
import { selectSettings } from "../../../../stores/settings/settingsSelectors";
import { createExtractAction } from "../../../../stores/elements/elementsActions";
import { bytesToBase64 } from "../../../../utils/bytesToBase64";
import errorToString from "../../../../utils/errorToString";
import { useRecordExtractReadPoint } from "../../readPoint/readPointContext";
import {
	collectedPiecesCommitted,
	pieceCollected,
} from "../../../../stores/collectedPieces/collectedPiecesReducer";
import { useElementCreatedNotification } from "../../hooks/useElementCreatedNotification";
import CollectedPiecesStrip from "../../components/CollectedPiecesStrip";
import {
	ADD_AI_CONTEXT_BUTTON,
	COLLECT_BUTTON,
	EXTRACT_BUTTON,
} from "../../utils/highlightFloatingMenuButtons";
import { usePdfCore } from "../core/pdfCoreContext";
import {
	buildHighlightAnnotations,
	EXTRACT_HIGHLIGHT_COLOR,
} from "./pdfHighlightAnnotations";
import { useMenuGoesAbove } from "./useMenuGoesAbove";
import { usePdfHighlights } from "./pdfHighlightsContext";

export default function PdfCaptureMenu() {
	const snapshot = useSnapshot();
	const interaction = useInteraction();
	const capturing = useInteractionState(
		state => state.activeToolId === SNAPSHOT_TOOL,
	);
	const documents = useDocuments();
	const { learningAssetId } = usePdfCore();
	const { addHighlights } = usePdfHighlights();
	const recordReadPoint = useRecordExtractReadPoint();
	const dispatch = useAppDispatch();
	const notifyCreated = useElementCreatedNotification();
	const saving = useRef(false);
	const menuRef = useRef<HTMLDivElement>(null);
	const aiEnabled = useAppSelector(selectSettings)?.enableAi ?? false;
	const [keptSnapshot, setKeptSnapshot] = useState<typeof snapshot>(null);
	// Collecting or adding to the AI chat leaves the menu open, with the rest at hand.
	const isKeptOpen = snapshot !== null && snapshot === keptSnapshot;

	useEffect(() => {
		if (!capturing) return;
		function cancel(event: KeyboardEvent) {
			if (event.key === "Escape" && !saving.current) {
				event.preventDefault();
				interaction.activateDefaultTool();
			}
		}
		document.addEventListener("keydown", cancel);
		return () => document.removeEventListener("keydown", cancel);
	}, [capturing, interaction]);

	useEffect(() => {
		if (!isKeptOpen) return;
		const finish = () => interaction.activateDefaultTool();
		// Before the Stage sees the press, as the capture tool would take it as a capture of the whole page.
		function finishOutside({ target }: PointerEvent) {
			if (!(target instanceof Element)) return;
			// A toolbar button, such as Cancel capture, acts on the tool itself.
			if (menuRef.current?.contains(target) || target.closest("button"))
				return;
			finish();
		}
		document.addEventListener("pointerdown", finishOutside, true);
		const stopListening = dispatch(
			addListener({
				actionCreator: collectedPiecesCommitted,
				effect: finish,
			}),
		);
		return () => {
			document.removeEventListener("pointerdown", finishOutside, true);
			stopListening();
		};
	}, [isKeptOpen, interaction, dispatch]);

	async function readFigure() {
		if (!snapshot) return null;
		const pageIndex = documents.getPageIndex(snapshot.page);
		const image = await snapshot.image;
		const blob = await image.blob();
		const bytes = new Uint8Array(await blob.arrayBuffer());
		const figure = document.createElement("img");
		// Creating the extract ingests embedded images into Amber’s normal asset store.
		figure.src = `data:image/png;base64,${bytesToBase64(bytes)}`;
		figure.alt = `Figure from page ${pageIndex + 1}`;
		return { figure, pageIndex, rect: snapshot.rect };
	}

	/** Makes the captured area an extract, or with `collect` one of the collected pieces. */
	async function save(collect = false) {
		if (!snapshot || saving.current) return;
		saving.current = true;
		try {
			const capture = await readFigure();
			if (!capture) return;
			const { figure, pageIndex, rect } = capture;
			if (collect) {
				dispatch(
					pieceCollected(
						{
							id: crypto.randomUUID(),
							preview: figure.alt,
							imageSrc: figure.src,
							content: htmlToLexicalJson(figure.outerHTML),
							source: {
								kind: "pdf",
								regions: [{ pageIndex, rect }],
							},
						},
						{ type: "learningAsset", id: learningAssetId },
					),
				);
				recordReadPoint(pageIndex + 1, 0);
				setKeptSnapshot(snapshot);
				return;
			}
			const id = crypto.randomUUID();
			const annotations = buildHighlightAnnotations(
				[{ pageIndex, rect }],
				id,
				"extract",
				EXTRACT_HIGHLIGHT_COLOR,
			);
			const saved = await dispatch(
				createExtractAction({
					id,
					meta: {
						name: figure.alt,
						parent: {
							type: "learningAsset",
							id: learningAssetId,
						},
						origin: { type: "inherited" },
					},
					content: htmlToLexicalJson(figure.outerHTML),
					pdfRegions: annotations,
				}),
			);
			if (!saved) return;
			addHighlights(annotations, true);
			recordReadPoint(pageIndex + 1, 0);
			interaction.activateDefaultTool();
			notifyCreated({
				elementId: { type: "extract", id },
				source: { type: "learningAsset", id: learningAssetId },
				message: "Extract created",
			});
		} catch (error) {
			notifications.show({
				color: "red",
				message: `Could not capture this area. ${errorToString(error)}`,
			});
		} finally {
			saving.current = false;
		}
	}

	async function addToAiContext() {
		if (!snapshot || saving.current) return;
		saving.current = true;
		try {
			const capture = await readFigure();
			if (!capture) return;
			await dispatch(attachAiPictureAction(capture.figure.src));
			setKeptSnapshot(snapshot);
		} catch (error) {
			notifications.show({
				color: "red",
				message: `Could not add this area. ${errorToString(error)}`,
			});
		} finally {
			saving.current = false;
		}
	}

	// Bound only while an area is captured, when no text can be selected.
	useAppHotkeys(
		snapshot
			? [
					[CREATE_EXTRACT_SHORTCUT, () => void save()],
					[COLLECT_SELECTION_SHORTCUT, () => void save(true)],
					...(aiEnabled
						? [
								[
									ADD_TO_AI_CONTEXT_SHORTCUT,
									() => void addToAiContext(),
								] satisfies AppHotkeyItem,
							]
						: []),
				]
			: [],
	);

	if (!snapshot) return null;
	return (
		<CaptureMenuBar
			key={Object.values(snapshot.rect).join()}
			anchor={{ page: snapshot.page, bounds: snapshot.rect }}
			menuRef={menuRef}
			onExtract={() => void save()}
			onCollect={() => void save(true)}
			onAddToAiContext={
				aiEnabled ? () => void addToAiContext() : undefined
			}
		/>
	);
}

/** The captured area's menu, without Cloze or AI cards, which need text; mounts with each area, so it opens a frame later for the pop to play. */
function CaptureMenuBar({
	anchor,
	menuRef,
	onExtract,
	onCollect,
	onAddToAiContext,
}: {
	anchor: Pick<AnchorTarget, "page" | "bounds">;
	menuRef: Ref<HTMLDivElement>;
	onExtract: () => void;
	onCollect: () => void;
	/** Omitted while AI is off. */
	onAddToAiContext?: () => void;
}) {
	const opened = useMounted();
	const above = useMenuGoesAbove(anchor, false);
	return (
		<SnapshotMenu placement={above ? "top" : "bottom"}>
			<Transition
				mounted={opened}
				transition={centeredFloatingMenuPop(above)}
				duration={MOTION_DURATION_MS}
				timingFunction={MOTION_EASING}>
				{transitionStyles => (
					<FloatingMenuBar
						ref={menuRef}
						style={{ ...UNPLACED_MENU_STYLE, ...transitionStyles }}
						layout="rows"
						above={above}
						items={[
							{ ...EXTRACT_BUTTON, onClick: onExtract },
							{ ...COLLECT_BUTTON, onClick: onCollect },
							{
								...ADD_AI_CONTEXT_BUTTON,
								isVisible: onAddToAiContext !== undefined,
								onClick: onAddToAiContext,
							},
							{
								section: true,
								name: "collected-pieces",
								Content: CollectedPiecesStrip,
							},
						]}
					/>
				)}
			</Transition>
		</SnapshotMenu>
	);
}
