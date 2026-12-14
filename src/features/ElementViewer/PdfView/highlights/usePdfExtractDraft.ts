import { useRef, useState } from "react";
import { notifications } from "@mantine/notifications";
import useAppDispatch from "../../../../hooks/useAppDispatch";
import { createExtractAction } from "../../../../stores/elements/elementsActions";
import errorToString from "../../../../utils/errorToString";
import { useRecordExtractReadPoint } from "../../readPoint/readPointContext";
import { usePdfCore } from "../core/pdfCoreContext";
import { buildPdfExtractDto } from "./pdfFloatingMenuContent";
import {
	buildHighlightAnnotations,
	EXTRACT_HIGHLIGHT_COLOR,
	PageRect,
} from "./pdfHighlightAnnotations";
import { usePdfHighlights } from "./pdfHighlightsContext";

export interface PdfExtractPiece {
	html: string;
	regions: { pageIndex: number; rect: PageRect }[];
}

export type AddPdfExtractPiece = (
	read: () => Promise<PdfExtractPiece | null>,
) => Promise<boolean>;

export function usePdfExtractDraft() {
	const { learningAssetId } = usePdfCore();
	const { addHighlights } = usePdfHighlights();
	const recordReadPoint = useRecordExtractReadPoint();
	const dispatch = useAppDispatch();
	const [pieces, setPieces] = useState<PdfExtractPiece[]>([]);
	const [busy, setBusy] = useState(false);
	const pending = useRef(false);

	async function run(work: () => Promise<boolean>) {
		if (pending.current) return false;
		pending.current = true;
		setBusy(true);
		try {
			return await work();
		} catch (error) {
			notifications.show({ color: "red", message: errorToString(error) });
			return false;
		} finally {
			pending.current = false;
			setBusy(false);
		}
	}

	const add: AddPdfExtractPiece = read =>
		run(async () => {
			const piece = await read();
			if (!piece) return false;
			setPieces(current => [...current, piece]);
			return true;
		});

	function finish() {
		return run(async () => {
			if (pieces.length === 0) return false;
			const dto = buildPdfExtractDto(
				pieces.map(piece => piece.html).join(""),
				{ type: "learningAsset", id: learningAssetId },
			);
			// Keep separate highlights even when two pieces come from the same page.
			const annotations = pieces.flatMap(piece =>
				buildHighlightAnnotations(
					piece.regions,
					dto.id,
					"extract",
					EXTRACT_HIGHLIGHT_COLOR,
				),
			);
			if (
				!(await dispatch(
					createExtractAction({ ...dto, pdfRegions: annotations }),
				))
			)
				return false;
			addHighlights(annotations, true);
			recordReadPoint(
				Math.max(
					...annotations.map(annotation => annotation.pageIndex),
				) + 1,
				0,
			);
			setPieces([]);
			return true;
		});
	}

	const regionsByPage = new Map<number, PageRect[]>();
	for (const piece of pieces) {
		for (const { pageIndex, rect } of piece.regions) {
			const page = regionsByPage.get(pageIndex);
			if (page) page.push(rect);
			else regionsByPage.set(pageIndex, [rect]);
		}
	}

	return {
		regionsByPage,
		add,
		finish,
		busy,
		count: pieces.length,
		cancel: () => {
			if (!pending.current) setPieces([]);
		},
	};
}
