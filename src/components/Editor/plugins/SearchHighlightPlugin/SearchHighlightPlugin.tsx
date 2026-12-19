import { useEffect } from "react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $getRoot, COMMAND_PRIORITY_LOW } from "lexical";
import { createDOMRange } from "@lexical/selection";
import { HIDDEN_CLOZES_CHANGED_COMMAND } from "../ClozePlugin/ClozeSyntaxPlugin";
import { findMatches } from "./findMatches";
import { buildOffsetMap, offsetToPoint } from "./offsetToPoint";
import { useSearchHighlightRegistry } from "./searchHighlightRegistryContext";

interface SearchHighlightPluginProps {
	/** Unique key identifying this editor instance among any others on screen. */
	editorKey: string;
	query: string;
	caseSensitive: boolean;
	/** Local index (within this editor's own matches) of the globally-current match, or null if this editor doesn't own it. */
	currentMatchLocalIndex: number | null;
	/** Reports this editor's own match count — authoritative for this editor. */
	onMatches: (editorKey: string, count: number) => void;
}

/**
 * Finds `query` within this editor's text and pushes match ranges into the
 * shared highlight registry, without touching document content.
 */
export default function SearchHighlightPlugin({
	editorKey,
	query,
	caseSensitive,
	currentMatchLocalIndex,
	onMatches,
}: SearchHighlightPluginProps) {
	const [editor] = useLexicalComposerContext();
	const searchHighlightRegistry = useSearchHighlightRegistry();

	useEffect(() => {
		const recompute = () => {
			if (!query) {
				onMatches(editorKey, 0);
				searchHighlightRegistry.clear(editorKey);
				searchHighlightRegistry.setCurrent(null);
				return;
			}

			// Named, as `$isHiddenInCloze` looks the cloze's DOM up through the editor.
			editor.getEditorState().read(
				() => {
					const { text, entries } = buildOffsetMap($getRoot());
					const matches = findMatches(text, query, caseSensitive);

					// One entry per match, so a match's local index points at its own range.
					const ranges = matches.map(match => {
						const anchor = offsetToPoint(entries, match.start);
						const focus = offsetToPoint(entries, match.end);
						if (!anchor || !focus) return null;
						return createDOMRange(
							editor,
							anchor.node,
							anchor.offset,
							focus.node,
							focus.offset,
						);
					});

					// Counted from the text, not the ranges: those are missing while the editor's DOM mounts or unmounts.
					onMatches(editorKey, matches.length);

					const currentRange =
						currentMatchLocalIndex !== null
							? (ranges[currentMatchLocalIndex] ?? null)
							: null;

					searchHighlightRegistry.setAll(editorKey, ranges);
					if (currentRange)
						searchHighlightRegistry.setCurrent(currentRange);
				},
				{ editor },
			);
		};

		recompute();
		const unregisterUpdate = editor.registerUpdateListener(recompute);
		// Hidden clozes are skipped, and whether they're hidden shows only in the DOM.
		const unregisterHidden = editor.registerCommand(
			HIDDEN_CLOZES_CHANGED_COMMAND,
			() => {
				recompute();
				return false;
			},
			COMMAND_PRIORITY_LOW,
		);
		return () => {
			unregisterUpdate();
			unregisterHidden();
		};
	}, [
		editor,
		editorKey,
		searchHighlightRegistry,
		query,
		caseSensitive,
		currentMatchLocalIndex,
		onMatches,
	]);

	// Drops this editor's ranges when it unmounts, not just on query change.
	useEffect(() => {
		return () => {
			searchHighlightRegistry.clear(editorKey);
		};
	}, [editorKey, searchHighlightRegistry]);

	return null;
}
