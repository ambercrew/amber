import { useRef } from "react";
import { useLocation } from "react-router";
import { Container } from "@mantine/core";
import { LexicalEditor } from "lexical";
import ContentOriginPanel from "./ContentOriginPanel";
import ElementEditor from "./ElementEditor";
import SearchHighlightPlugin from "../../../components/Editor/plugins/SearchHighlightPlugin/SearchHighlightPlugin";
import ExtractAiCardsButton from "./ExtractAiCardsButton";
import RevealBlockPlugin from "./RevealBlockPlugin";
import RevealHighlightPlugin from "../../../components/Editor/plugins/HighlightPlugin/RevealHighlightPlugin";
import { readSpotNavigationState } from "../../../types/elements/spotNavigationState";
import { ExtractResponseDto } from "../../../api/elements/dto/anyElementDto";
import { FloatingMenuItem } from "../../../components/Editor/plugins/FloatingMenuPlugin";
import { HighlightCreatedPayload } from "../../../components/Editor/plugins/HighlightPlugin/highlightCommands";
import { ElementId } from "../../../types/elements/elementId";
import CollectedPiecesOverlay from "../collect/CollectedPiecesOverlay";
import CollectPlugin from "../collect/CollectPlugin";
import { useElementCollect } from "../collect/useElementCollect";
import { useEditorFindInPage } from "../hooks/useEditorFindInPage";
import { useLineWidthContainerProps } from "../../../hooks/useLineWidthContainerProps";

const EXTRACT_EDITOR_KEYS = ["extract"];
const EXTRACT_SEQ = 0;
const EXTRACT_SEQS = [EXTRACT_SEQ];

interface ExtractElementViewerProps {
	elementId: ElementId;
	extract: ExtractResponseDto;
	buttons: FloatingMenuItem[];
	onChange: (content: string) => Promise<void>;
	onHighlightCreated?: (payload: HighlightCreatedPayload) => void;
}

export default function ExtractElementViewer({
	elementId,
	extract,
	buttons,
	onChange,
	onHighlightCreated,
}: ExtractElementViewerProps) {
	const { query, caseSensitive, onMatches, matchIndexFor } =
		useEditorFindInPage(EXTRACT_EDITOR_KEYS);
	const containerProps = useLineWidthContainerProps();
	const editorRef = useRef<LexicalEditor | null>(null);
	const location = useLocation();
	const { revealHighlightOf, revealBlock } = readSpotNavigationState(
		location.state,
	);
	const collect = useElementCollect(elementId.id, EXTRACT_SEQS);

	const handleChange = async (content: string) => {
		await onChange(content);
		collect.onEditorSaved(EXTRACT_SEQ, content);
	};

	return (
		<Container {...containerProps} py="lg">
			<CollectedPiecesOverlay ranges={collect.ranges} />
			<ExtractAiCardsButton elementId={elementId} editorRef={editorRef} />
			<ElementEditor
				key={`extract-${elementId.id}`}
				initialContent={extract.content}
				buttons={buttons}
				onChange={handleChange}
				onHighlightCreated={onHighlightCreated}
				editorRef={editorRef}>
				<SearchHighlightPlugin
					editorKey="extract"
					query={query}
					caseSensitive={caseSensitive}
					currentMatchLocalIndex={matchIndexFor("extract")}
					onMatches={onMatches}
				/>
				<RevealHighlightPlugin
					highlightOf={revealHighlightOf}
					revealKey={location.key}
				/>
				<RevealBlockPlugin
					block={revealBlock}
					revealKey={location.key}
				/>
				<CollectPlugin seq={EXTRACT_SEQ} host={collect} />
			</ElementEditor>
			<ContentOriginPanel meta={extract.meta} />
		</Container>
	);
}
