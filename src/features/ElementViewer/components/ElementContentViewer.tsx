import { useCallback, useState } from "react";
import CardElementViewer from "./CardElementViewer";
import ExtractElementViewer from "./ExtractElementViewer";
import FindInPageBar from "./FindInPageBar";
import RemoveHighlightModal from "./RemoveHighlightModal";
import LearningAssetView from "../LearningAssetView/LearningAssetView";
import PdfLearningAssetView from "../PdfView/PdfLearningAssetView";
import SearchHighlightOverlay from "../../../components/Editor/plugins/SearchHighlightPlugin/SearchHighlightOverlay";
import { SearchHighlightRegistry } from "../../../components/Editor/plugins/SearchHighlightPlugin/searchHighlightRegistry";
import { SearchHighlightRegistryContext } from "../../../components/Editor/plugins/SearchHighlightPlugin/searchHighlightRegistryContext";
import {
	updateCard,
	updateExtract,
} from "../../../api/elements/api/elementsApi";
import { AnyElementDto } from "../../../api/elements/dto/anyElementDto";
import { useElementViewerButtons } from "../hooks/useElementViewerButtons";
import { useHighlightCreatedHandler } from "../hooks/useHighlightCreatedHandler";
import { CardContent } from "../../../types/elements/cardContent";
import { useCollectedPieces } from "../hooks/useCollectedPieces";
import { useCardViewerKey } from "../hooks/useCardViewerKey";

type ContentElement = Exclude<AnyElementDto, { type: "folder" }>;

/** Everything an open card, extract or learning asset needs, which brings in the editor. */
export default function ElementContentViewer({
	currentElement,
}: {
	currentElement: ContentElement;
}) {
	const elementId = currentElement.data.meta.elementId;
	const cardViewerKey = useCardViewerKey(elementId.id);
	const [searchHighlightRegistry] = useState(
		() => new SearchHighlightRegistry(),
	);
	const {
		buttons,
		pendingHighlightRemoval,
		confirmHighlightRemoval,
		cancelHighlightRemoval,
	} = useElementViewerButtons(elementId);
	useCollectedPieces(elementId);
	const handleHighlightCreated = useHighlightCreatedHandler(elementId);

	const handleChange = useCallback(
		async (content: string) => {
			if (elementId.type !== "extract") return;
			await updateExtract({ id: elementId.id, content });
		},
		[elementId],
	);

	const handleCardChange = useCallback(
		async (content: CardContent) => {
			if (elementId.type !== "card") return;
			await updateCard({ id: elementId.id, content });
		},
		[elementId],
	);

	const isPdf =
		currentElement.type === "learningAsset" &&
		currentElement.data.type === "pdf";

	if (isPdf) {
		return (
			<PdfLearningAssetView
				key={`pdf-${elementId.id}`}
				learningAssetId={elementId.id}
				readPoint={currentElement.data.readPoint}
			/>
		);
	}

	return (
		<SearchHighlightRegistryContext value={searchHighlightRegistry}>
			<FindInPageBar />
			{/* A learning asset's search plugin paints its own, as they blur with its text. */}
			{currentElement.type !== "learningAsset" && (
				<SearchHighlightOverlay />
			)}
			<RemoveHighlightModal
				removal={pendingHighlightRemoval}
				onConfirm={confirmHighlightRemoval}
				onClose={cancelHighlightRemoval}
			/>
			{currentElement.type === "card" && (
				<CardElementViewer
					key={cardViewerKey}
					elementId={elementId}
					card={currentElement.data}
					buttons={buttons}
					onChange={handleCardChange}
					onHighlightCreated={handleHighlightCreated}
				/>
			)}
			{currentElement.type === "learningAsset" && (
				<LearningAssetView
					key={`learningAsset-${elementId.id}`}
					learningAssetId={elementId.id}
					readPoint={currentElement.data.readPoint}
					meta={currentElement.data.meta}
					buttons={buttons}
					onHighlightCreated={handleHighlightCreated}
				/>
			)}
			{currentElement.type === "extract" && (
				<ExtractElementViewer
					elementId={elementId}
					extract={currentElement.data}
					buttons={buttons}
					onChange={handleChange}
					onHighlightCreated={handleHighlightCreated}
				/>
			)}
		</SearchHighlightRegistryContext>
	);
}
