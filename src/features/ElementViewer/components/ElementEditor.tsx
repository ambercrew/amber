import { useCallback, useRef } from "react";
import { Alert } from "@mantine/core";
import { OnChangePlugin } from "@lexical/react/LexicalOnChangePlugin";
import { EditorRefPlugin } from "@lexical/react/LexicalEditorRefPlugin";
import { EditorState, LexicalEditor } from "lexical";
import Editor from "../../../components/Editor/Editor";
import {
	FloatingMenuItem,
	FloatingMenuPlugin,
} from "../../../components/Editor/plugins/FloatingMenuPlugin";
import { stripCodeThemes } from "../../../components/Editor/plugins/CodeHighlightPlugin/CodeHighlightExtension";
import { HighlightCreatedPayload } from "../../../components/Editor/plugins/HighlightPlugin/highlightCommands";
import { RenderOcclusionOverlay } from "../../../components/Editor/plugins/ImagePlugin/imageOcclusionOverlayContext";
import { ImageMenuTarget } from "../../../components/Editor/plugins/ImagePlugin/imageMenuContext";
import RootElementPlugin from "../../../components/Editor/plugins/RootElementPlugin";
import useApi from "../../../hooks/useApi";
import { useImageOcclusionMenuItems } from "../../ImageOcclusion/hooks/useImageOcclusionMenuItems";
import { renderOcclusionOverlay as renderStoredOcclusion } from "../../ImageOcclusion/review/renderOcclusionOverlay";
import { useAiPictureMenuItems } from "../hooks/useAiPictureMenuItems";
import useAutoSave from "../hooks/useAutoSave";

interface ElementEditorProps {
	initialContent: string;
	buttons: FloatingMenuItem[];
	onHighlightCreated?: (payload: HighlightCreatedPayload) => void;
	onChange: (content: string) => Promise<void>;
	/** Receives the editor's root element (see `RootElementPlugin`). */
	onRootElement?: (element: HTMLElement | null) => void;
	/** Extra items for the editor's right-click menu, if any. */
	contextMenuItems?: React.ReactNode;
	/** Called when the right-click menu closes. */
	onContextMenuClose?: () => void;
	/** Receives the Lexical editor, for reading its live content. */
	editorRef?: React.RefObject<LexicalEditor | null>;
	/** Draws an occlusion's masks; by default as its image was stored, masked or revealed. */
	renderOcclusionOverlay?: RenderOcclusionOverlay;
	/** Shown while the editor is empty (see `Editor`). */
	placeholder?: string;
	/** Extra Lexical plugins (e.g. `SearchHighlightPlugin`). */
	children?: React.ReactNode;
}

export default function ElementEditor({
	initialContent,
	buttons,
	onHighlightCreated,
	onChange,
	onRootElement,
	contextMenuItems,
	onContextMenuClose,
	editorRef,
	renderOcclusionOverlay = renderStoredOcclusion,
	placeholder,
	children,
}: ElementEditorProps) {
	const { callApi, errorMessage, clearErrorMessage } = useApi();
	const occlusionMenuItems = useImageOcclusionMenuItems();
	const aiMenuItems = useAiPictureMenuItems();
	const imageMenuItems = useCallback(
		(image: ImageMenuTarget) => [
			...occlusionMenuItems(image),
			...aiMenuItems(image),
		],
		[occlusionMenuItems, aiMenuItems],
	);
	const savedContent = useRef(initialContent);
	const handleSave = useCallback(
		async (content: string) => {
			const previous = savedContent.current;
			if (content === previous) return;
			// Set before saving, as an undo meanwhile must be saved too.
			savedContent.current = content;
			try {
				await onChange(content);
			} catch (e) {
				if (savedContent.current === content)
					savedContent.current = previous;
				throw e;
			}
		},
		[onChange],
	);
	const { onContentUpdate } = useAutoSave({
		onSave: handleSave,
		callApi,
	});

	// Serializing a large document is expensive, so it waits
	// until a save rather than running on every update.
	const handleChange = useCallback(
		(editorState: EditorState) => {
			onContentUpdate(() =>
				JSON.stringify(editorState.toJSON(), stripCodeThemes),
			);
		},
		[onContentUpdate],
	);

	return (
		<>
			{errorMessage && (
				<Alert
					color="red"
					title={errorMessage}
					withCloseButton
					onClose={clearErrorMessage}
					mb="sm"
				/>
			)}
			<Editor
				initialContent={initialContent}
				onHighlightCreated={onHighlightCreated}
				contextMenuItems={contextMenuItems}
				onContextMenuClose={onContextMenuClose}
				imageMenuItems={imageMenuItems}
				renderOcclusionOverlay={renderOcclusionOverlay}
				placeholder={placeholder}>
				<FloatingMenuPlugin buttons={buttons} />
				{editorRef && <EditorRefPlugin editorRef={editorRef} />}
				<OnChangePlugin
					onChange={handleChange}
					ignoreSelectionChange
					ignoreHistoryMergeTagChange
				/>
				{onRootElement && (
					<RootElementPlugin onRootElement={onRootElement} />
				)}
				{children}
			</Editor>
		</>
	);
}
