import { useCallback, useEffect, useRef, useState } from "react";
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
import { Alert, Button, Group, Paper, Text } from "@mantine/core";
import { useExtractCollection } from "../hooks/useExtractCollection";
import { useNavigate } from "react-router";
import { paths } from "../../../paths";

type ContentElement = Exclude<AnyElementDto, { type: "folder" }>;

/** Everything an open card, extract or learning asset needs, which brings in the editor. */
export default function ElementContentViewer({
	currentElement,
}: {
	currentElement: ContentElement;
}) {
	const elementId = currentElement.data.meta.elementId;
	const collection = useExtractCollection(elementId);
	const navigate = useNavigate();
	const [searchHighlightRegistry] = useState(
		() => new SearchHighlightRegistry(),
	);
	const {
		buttons,
		pendingHighlightRemoval,
		confirmHighlightRemoval,
		cancelHighlightRemoval,
	} = useElementViewerButtons(editor => void collection.add(editor));
	const handleHighlightCreated = useHighlightCreatedHandler(elementId);

	const frontContentRef = useRef("");
	const backContentRef = useRef("");

	useEffect(() => {
		if (currentElement.type !== "card") return;
		frontContentRef.current = currentElement.data.front;
		backContentRef.current = currentElement.data.back;
		// eslint-disable-next-line react-hooks/exhaustive-deps -- only reset refs when navigating to a different card
	}, [elementId.id]);

	const handleChange = useCallback(
		async (content: string) => {
			if (elementId.type !== "extract") return;
			await updateExtract({ id: elementId.id, content });
		},
		[elementId],
	);

	const handleFrontChange = useCallback(
		async (content: string) => {
			if (elementId.type !== "card") return;
			frontContentRef.current = content;
			await updateCard({
				id: elementId.id,
				front: content,
				back: backContentRef.current,
			});
		},
		[elementId],
	);

	const handleBackChange = useCallback(
		async (content: string) => {
			if (elementId.type !== "card") return;
			backContentRef.current = content;
			await updateCard({
				id: elementId.id,
				front: frontContentRef.current,
				back: content,
			});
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
			{(collection.collection !== null ||
				collection.errorMessage !== null ||
				collection.busy) && (
				<Paper
					withBorder
					p="xs"
					style={{ position: "sticky", top: 0, zIndex: 2 }}>
					<Group justify="space-between">
						<Text size="sm">
							{collection.collection?.count ?? 0} selections saved
							to extract
						</Text>
						<Group gap="xs">
							{collection.collection && (
								<Button
									size="compact-xs"
									variant="subtle"
									disabled={collection.busy}
									onClick={() =>
										void navigate(
											paths.element(
												"extract",
												collection.collection!.id,
											),
										)
									}>
									Open extract
								</Button>
							)}
							<Button
								size="compact-xs"
								loading={collection.busy}
								onClick={collection.finish}>
								Finish collecting
							</Button>
						</Group>
					</Group>
					{collection.errorMessage && (
						<Alert color="red" mt="xs">
							{collection.errorMessage}
						</Alert>
					)}
					{collection.linkWarning && (
						<Alert color="yellow" mt="xs">
							{collection.linkWarning}
						</Alert>
					)}
				</Paper>
			)}
			<FindInPageBar />
			<SearchHighlightOverlay />
			<RemoveHighlightModal
				removal={pendingHighlightRemoval}
				onConfirm={confirmHighlightRemoval}
				onClose={cancelHighlightRemoval}
			/>
			{currentElement.type === "card" && (
				<CardElementViewer
					elementId={elementId}
					card={currentElement.data}
					buttons={buttons}
					onFrontChange={handleFrontChange}
					onBackChange={handleBackChange}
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
