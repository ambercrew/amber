import { useState } from "react";
import { useLocation } from "react-router";
import { Group, Stack, Text } from "@mantine/core";
import type { Icon } from "@phosphor-icons/react";
import { FloatingMenuItem } from "../../../components/Editor/plugins/FloatingMenuPlugin";
import { HighlightCreatedPayload } from "../../../components/Editor/plugins/HighlightPlugin/highlightCommands";
import RevealHighlightPlugin from "../../../components/Editor/plugins/HighlightPlugin/RevealHighlightPlugin";
import { RenderOcclusionOverlay } from "../../../components/Editor/plugins/ImagePlugin/imageOcclusionOverlayContext";
import SearchHighlightPlugin from "../../../components/Editor/plugins/SearchHighlightPlugin/SearchHighlightPlugin";
import { readSpotNavigationState } from "../../../types/elements/spotNavigationState";
import { CollectHost } from "../collect/collectHost";
import CollectPlugin from "../collect/CollectPlugin";
import { useEditorFindInPage } from "../hooks/useEditorFindInPage";
import { CARD_EDITORS, CardEditor } from "../cardTypes/cardViewProps";
import ElementEditor from "./ElementEditor";

interface CardSideProps {
	icon: Icon;
	label: string;
	/** Shown at the end of the label's row. */
	action?: React.ReactNode;
	children: React.ReactNode;
}

/** A card side's label above its content. */
export function CardSide({
	icon: SideIcon,
	label,
	action,
	children,
}: CardSideProps) {
	return (
		<Stack gap="md">
			<Group gap="xs" wrap="nowrap">
				<SideIcon size={18} />
				<Text size="sm" c="dimmed" tt="uppercase" flex={1}>
					{label}
				</Text>
				{action}
			</Group>
			{children}
		</Stack>
	);
}

type FindInPage = ReturnType<typeof useEditorFindInPage>;

interface CardSideSearchProps {
	editorKey: string;
	findInPage: FindInPage;
}

function CardSideSearch({ editorKey, findInPage }: CardSideSearchProps) {
	const { query, caseSensitive, matchIndexFor, onMatches } = findInPage;
	return (
		<SearchHighlightPlugin
			editorKey={editorKey}
			query={query}
			caseSensitive={caseSensitive}
			currentMatchLocalIndex={matchIndexFor(editorKey)}
			onMatches={onMatches}
		/>
	);
}

interface CardSideEditorProps {
	/** Which of the card's editors this is. */
	editor: CardEditor;
	findInPage: FindInPage;
	content: string;
	/** Extra Lexical plugins. */
	children?: React.ReactNode;
	collect: CollectHost;
	buttons: FloatingMenuItem[];
	onChange: (content: string) => Promise<void>;
	onHighlightCreated?: (payload: HighlightCreatedPayload) => void;
	/** Replaces how an occlusion's masks are drawn (see `ElementEditor`). */
	renderOcclusionOverlay?: RenderOcclusionOverlay;
	/** Shown while the field is empty, saying what goes in it. */
	placeholder?: string;
}

export function CardSideEditor({
	editor,
	findInPage,
	content,
	collect,
	buttons,
	onChange,
	onHighlightCreated,
	renderOcclusionOverlay,
	placeholder,
	children,
}: CardSideEditorProps) {
	// The editor reads its content only on mount, while `content` follows what it saves.
	const [initialContent] = useState(content);
	const location = useLocation();
	const { revealHighlightOf } = readSpotNavigationState(location.state);
	const { key, seq } = CARD_EDITORS[editor];

	return (
		<ElementEditor
			initialContent={initialContent}
			buttons={buttons}
			onChange={onChange}
			onHighlightCreated={onHighlightCreated}
			renderOcclusionOverlay={renderOcclusionOverlay}
			placeholder={placeholder}>
			<CardSideSearch editorKey={key} findInPage={findInPage} />
			<RevealHighlightPlugin
				highlightOf={revealHighlightOf}
				revealKey={location.key}
			/>
			<CollectPlugin seq={seq} host={collect} />
			{children}
		</ElementEditor>
	);
}
