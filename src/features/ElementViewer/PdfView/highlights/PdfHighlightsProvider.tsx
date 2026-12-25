import {
	PropsWithChildren,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { notifications } from "@mantine/notifications";
import {
	getPdfHighlights,
	updatePdfHighlights,
} from "../../../../api/elements/api/elementsApi";
import { useRemoveHighlightsCommand } from "../../hooks/useRemoveHighlightsCommand";
import errorToString from "../../../../utils/errorToString";
import {
	parseStoredHighlights,
	PdfHighlightAnnotation,
	serializeHighlights,
} from "./pdfHighlightAnnotations";
import {
	groupHighlightsByPage,
	PdfHighlightsContext,
} from "./pdfHighlightsContext";

function showHighlightError(message: string, error: unknown) {
	// eslint-disable-next-line no-console
	console.error(error);
	notifications.show({
		message: `${message} ${errorToString(error)}`,
		color: "red",
	});
}

interface PdfHighlightsProviderProps extends PropsWithChildren {
	learningAssetId: string;
}

/** Loads the learning asset's highlights and saves them back as they change. Remounted per asset, with the viewer. */
export default function PdfHighlightsProvider({
	learningAssetId,
	children,
}: PdfHighlightsProviderProps) {
	const [highlights, setHighlights] = useState<PdfHighlightAnnotation[]>([]);
	// `null` until loaded; stays `null` after a failed load, so saving can't replace the unread highlights with none.
	const [loaded, setLoaded] = useState<PdfHighlightAnnotation[] | null>(null);
	const changedRef = useRef(false);
	const savedRef = useRef<PdfHighlightAnnotation[]>([]);
	const atomicSavedRef = useRef<PdfHighlightAnnotation[]>([]);
	// Chained, so saves land in the order they were made and an earlier one can't overwrite a later one.
	const saveQueueRef = useRef<Promise<unknown>>(Promise.resolve());

	useEffect(() => {
		let cancelled = false;
		getPdfHighlights(learningAssetId)
			.then(({ highlightsJson }) => {
				if (cancelled) return;
				const stored = parseStoredHighlights(highlightsJson);
				savedRef.current = stored;
				// Keeps highlights made while loading.
				setHighlights(current => {
					const savedIds = new Set(stored.map(item => item.id));
					return [
						...stored,
						...current.filter(item => !savedIds.has(item.id)),
					];
				});
				setLoaded(stored);
			})
			.catch((error: unknown) => {
				if (cancelled) return;
				showHighlightError(
					"Could not load this PDF's highlights — new highlights won't be saved.",
					error,
				);
			});
		return () => {
			cancelled = true;
		};
	}, [learningAssetId]);

	useEffect(() => {
		if (!loaded || !changedRef.current) return;
		changedRef.current = false;
		const highlightsJson = serializeHighlights(highlights);
		const atomicSaved = atomicSavedRef.current;
		saveQueueRef.current = saveQueueRef.current
			.then(async () => {
				await updatePdfHighlights({
					learningAssetId,
					highlightsJson,
					previousHighlightsJson: serializeHighlights([
						...new Map(
							[...savedRef.current, ...atomicSaved].map(item => [
								item.id,
								item,
							]),
						).values(),
					]),
				});
				savedRef.current = highlights;
			})
			.catch((error: unknown) =>
				showHighlightError(
					"Could not save this PDF's highlights.",
					error,
				),
			);
	}, [highlights, loaded, learningAssetId]);

	const addHighlights = useCallback(
		(added: PdfHighlightAnnotation[], alreadySaved = false) => {
			if (added.length === 0) return;
			if (alreadySaved)
				atomicSavedRef.current = [...atomicSavedRef.current, ...added];
			if (!alreadySaved) changedRef.current = true;
			setHighlights(current => {
				const ids = new Set(current.map(item => item.id));
				return [...current, ...added.filter(item => !ids.has(item.id))];
			});
		},
		[],
	);
	const removeHighlights = useCallback((ids: string[]) => {
		if (ids.length === 0) return;
		const removed = new Set(ids);
		changedRef.current = true;
		setHighlights(current => current.filter(({ id }) => !removed.has(id)));
	}, []);

	// Sent by Undo, with the ids of the elements made from the highlights, as in the text views.
	useRemoveHighlightsCommand(
		learningAssetId,
		({ highlightIds }) =>
			removeHighlights(
				highlights
					.filter(({ custom }) =>
						highlightIds.includes(custom.elementId),
					)
					.map(({ id }) => id),
			),
		loaded !== null,
	);

	const highlightsByPage = useMemo(
		() => groupHighlightsByPage(highlights),
		[highlights],
	);
	const value = useMemo(
		() => ({
			highlights,
			highlightsByPage,
			addHighlights,
			removeHighlights,
		}),
		[highlights, highlightsByPage, addHighlights, removeHighlights],
	);
	return (
		<PdfHighlightsContext value={value}>{children}</PdfHighlightsContext>
	);
}
