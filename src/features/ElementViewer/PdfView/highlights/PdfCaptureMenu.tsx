import { useEffect, useRef } from "react";
import { Transition } from "@mantine/core";
import { useMounted } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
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
import { useAppHotkeys } from "../../../../commands/useAppHotkeys";
import FloatingMenuBar from "../../../../components/FloatingMenuBar/FloatingMenuBar";
import { centeredFloatingMenuPop } from "../../../../components/FloatingMenuBar/floatingMenuPop";
import { MOTION_DURATION_MS, MOTION_EASING } from "../../../../config/motion";
import { htmlToLexicalJson } from "../../../../components/Editor/lexicalJsonConversion";
import useAppDispatch from "../../../../hooks/useAppDispatch";
import { createExtractAction } from "../../../../stores/elements/elementsActions";
import { bytesToBase64 } from "../../../../utils/bytesToBase64";
import errorToString from "../../../../utils/errorToString";
import { useRecordExtractReadPoint } from "../../readPoint/readPointContext";
import {
	ADD_TO_EXTRACT_BUTTON,
	EXTRACT_BUTTON,
} from "../../utils/highlightFloatingMenuButtons";
import { usePdfCore } from "../core/pdfCoreContext";
import {
	buildHighlightAnnotations,
	EXTRACT_HIGHLIGHT_COLOR,
} from "./pdfHighlightAnnotations";
import { usePdfHighlights } from "./pdfHighlightsContext";
import type { AddPdfExtractPiece } from "./usePdfExtractDraft";

export default function PdfCaptureMenu({
	onAddPiece,
}: {
	onAddPiece?: AddPdfExtractPiece;
}) {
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
	const saving = useRef(false);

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

	async function save(toDraft = false) {
		if (!snapshot || saving.current) return;
		saving.current = true;
		try {
			if (toDraft) {
				const added = await onAddPiece?.(async () => {
					const capture = await readFigure();
					return (
						capture && {
							html: capture.figure.outerHTML,
							regions: [
								{
									pageIndex: capture.pageIndex,
									rect: capture.rect,
								},
							],
						}
					);
				});
				if (added) interaction.activateDefaultTool();
				return;
			}
			const capture = await readFigure();
			if (!capture) return;
			const { figure, pageIndex, rect } = capture;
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
		} catch (error) {
			notifications.show({
				color: "red",
				message: `Could not capture this area. ${errorToString(error)}`,
			});
		} finally {
			saving.current = false;
		}
	}

	// Bound only while an area is captured, when no text can be selected.
	useAppHotkeys(
		snapshot && EXTRACT_BUTTON.shortcut
			? [[EXTRACT_BUTTON.shortcut, () => void save()]]
			: [],
	);

	return (
		<SnapshotMenu>
			<CaptureMenuBar
				onExtract={() => void save()}
				onAddPiece={onAddPiece ? () => void save(true) : undefined}
			/>
		</SnapshotMenu>
	);
}

/** The captured area's menu; mounts with each area, so it opens a frame later for the pop to play. */
function CaptureMenuBar({
	onExtract,
	onAddPiece,
}: {
	onExtract: () => void;
	onAddPiece?: () => void;
}) {
	const opened = useMounted();
	return (
		<Transition
			mounted={opened}
			transition={centeredFloatingMenuPop(false)}
			duration={MOTION_DURATION_MS}
			timingFunction={MOTION_EASING}>
			{transitionStyles => (
				<FloatingMenuBar
					style={transitionStyles}
					items={[
						{ ...EXTRACT_BUTTON, onClick: onExtract },
						{
							...ADD_TO_EXTRACT_BUTTON,
							isVisible: !!onAddPiece,
							onClick: onAddPiece,
						},
					]}
				/>
			)}
		</Transition>
	);
}
