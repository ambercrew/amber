import { useCallback, useMemo, useState } from "react";
import { flushSync } from "react-dom";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { LexicalExtensionComposer } from "@lexical/react/LexicalExtensionComposer";
import { configExtension, defineExtension } from "lexical";
import { $isCodeNode, CodeIndentExtension } from "@lexical/code-core";
import {
	$defaultShouldInsertAfter,
	ClickAfterLastBlockExtension,
} from "@lexical/extension";
import { LinkExtension } from "@lexical/link";
import { ListExtension } from "@lexical/list";
import { RichTextExtension } from "@lexical/rich-text";
import {
	Box,
	Menu,
	Text,
	Typography,
	useComputedColorScheme,
} from "@mantine/core";
import { SlashMenuPlugin } from "./plugins/SlashMenuPlugin";
import { CodeLanguagePlugin } from "./plugins/CodePlugin/CodeLanguagePlugin";
import { DragOutCopiesExtension } from "./plugins/DragOutCopiesExtension";
import { MarkdownShortcutsExtension } from "./plugins/MarkdownShortcutsExtension";
import { EquationExtension } from "./plugins/EquationPlugin/EquationExtension";
import { CodeHighlightExtension } from "./plugins/CodeHighlightPlugin/CodeHighlightExtension";
import { codeThemeFor } from "./plugins/CodeHighlightPlugin/codeLoads";
import {
	HighlightCreatedListener,
	HighlightPlugin,
} from "./plugins/HighlightPlugin/HighlightPlugin";
import { HighlightCreatedPayload } from "./plugins/HighlightPlugin/highlightCommands";
import { HistoryEffectsExtension } from "./plugins/HistoryPlugin/HistoryEffectsExtension";
import { ImagePlugin } from "./plugins/ImagePlugin/ImagePlugin";
import { EquationEditingPlugin } from "./plugins/EquationPlugin/EquationEditingPlugin";
import {
	ImageMenuItems,
	ImageMenuItemsContext,
} from "./plugins/ImagePlugin/imageMenuContext";
import {
	ImageOcclusionOverlayContext,
	RenderOcclusionOverlay,
} from "./plugins/ImagePlugin/imageOcclusionOverlayContext";
import { LinkClickPlugin } from "./plugins/LinkPlugin/LinkClickPlugin";
import { LinkOpenerProvider } from "./plugins/LinkPlugin/LinkOpenerProvider";
import { LinkMenuItems } from "./plugins/LinkPlugin/LinkMenuItems";
import { EditLinkModal } from "./plugins/LinkPlugin/EditLinkModal";
import type { LinkTarget } from "./plugins/LinkPlugin/linkTarget";
import { isWebUrl } from "./plugins/LinkPlugin/isWebUrl";
import {
	editorExtensionDependencies,
	editorNodes,
	editorTheme,
} from "./editorExtension";
import styles from "./Editor.module.css";
import { useIsCoarsePointer } from "../../hooks/useIsCoarsePointer";
import useAppSelector from "../../hooks/useAppSelector";
import { selectIsVirtualKeyboardSuppressed } from "../../stores/app/appSelectors";

interface EditorProps {
	initialContent?: string;
	children?: React.ReactNode;
	onHighlightCreated?: (payload: HighlightCreatedPayload) => void;
	contextMenuItems?: React.ReactNode;
	/** Called when the right-click menu closes. */
	onContextMenuClose?: () => void;
	/** Extra actions for an image's popover, e.g. image occlusion. */
	imageMenuItems?: ImageMenuItems;
	/** Draws an occlusion card's masks over its image. */
	renderOcclusionOverlay?: RenderOcclusionOverlay;
	/** Shown while the editor is empty; defaults to the slash command hint. */
	placeholder?: string;
}

export default function Editor({
	imageMenuItems,
	renderOcclusionOverlay,
	...props
}: EditorProps) {
	// Context only because Lexical renders images via `decorate()`, which takes no props.
	return (
		<LinkOpenerProvider>
			<ImageMenuItemsContext value={imageMenuItems ?? null}>
				<ImageOcclusionOverlayContext
					value={renderOcclusionOverlay ?? null}>
					<EditorContent {...props} />
				</ImageOcclusionOverlayContext>
			</ImageMenuItemsContext>
		</LinkOpenerProvider>
	);
}

function EditorContent({
	initialContent,
	children,
	onHighlightCreated,
	contextMenuItems,
	onContextMenuClose,
	placeholder = "Type '/' for commands...",
}: EditorProps) {
	const colorScheme = useComputedColorScheme("light");
	const [contextMenuLink, setContextMenuLink] = useState<LinkTarget | null>(
		null,
	);
	const [editedLink, setEditedLink] = useState<LinkTarget | null>(null);
	// The floating selection menu already covers this with a coarse pointer.
	const coarsePointer = useIsCoarsePointer();
	const contextMenuDisabled =
		coarsePointer || (!contextMenuItems && !contextMenuLink);
	const spellCheck = useAppSelector(
		state => state.settings.settings?.spellCheck ?? true,
	);
	const keyboardSuppressed = useAppSelector(
		selectIsVirtualKeyboardSuppressed,
	);
	const suppressKeyboard = keyboardSuppressed && coarsePointer;

	const handleContextMenuLink = useCallback((link: LinkTarget | null) => {
		flushSync(() => setContextMenuLink(link));
	}, []);

	const handleContextMenu = (event: React.MouseEvent) => {
		const inContent =
			event.target instanceof Element &&
			event.target.closest("[contenteditable]") !== null;
		if (inContent) return;

		setContextMenuLink(null);
		if (!contextMenuItems) event.preventDefault();
	};

	const editorExtension = useMemo(
		() =>
			defineExtension({
				dependencies: [
					...editorExtensionDependencies,
					EquationExtension,
					HistoryEffectsExtension,
					DragOutCopiesExtension,
					MarkdownShortcutsExtension,
					// A URL pasted over selected text links it.
					configExtension(LinkExtension, { validateUrl: isWebUrl }),
					// A list item can't skip a level.
					configExtension(ListExtension, { hasStrictIndent: true }),
					// Enter, an arrow or a click at inline code's edge, where its paragraph ends or starts, leaves the code.
					configExtension(RichTextExtension, {
						escapeFormatTriggers: {
							code: {
								onlyAtBoundary: true,
								arrow: true,
								click: true,
								enter: true,
							},
						},
					}),
					// A click below a last code block adds a paragraph after it, as with images and tables.
					configExtension(ClickAfterLastBlockExtension, {
						$shouldInsertAfter: node =>
							$defaultShouldInsertAfter(node) ||
							$isCodeNode(node),
					}),
					// ArrowDown or ArrowRight at the end of a last code block adds a paragraph after it.
					configExtension(CodeIndentExtension, {
						escapeWithArrows: true,
					}),
					configExtension(CodeHighlightExtension, {
						theme: codeThemeFor(colorScheme),
						lazy: true,
					}),
				],
				theme: {
					...editorTheme,
					text: {
						code: styles["inline-code"],
						strikethrough: styles.strikethrough,
						underline: styles.underline,
						underlineStrikethrough:
							styles["underline-strikethrough"],
					},
					code: styles["code-block"],
					hrSelected: styles["horizontal-rule-selected"],
					list: {
						nested: { listitem: styles["nested-list-item"] },
					},
				},
				name: "editor",
				namespace: "editor",
				nodes: editorNodes,
				$initialEditorState:
					initialContent === "" ? undefined : initialContent,
			}),
		// eslint-disable-next-line react-hooks/exhaustive-deps -- only apply initialContent once, at editor creation; colorScheme is the one prop allowed to rebuild the editor, so code blocks re-highlight with the matching Shiki theme
		[colorScheme],
	);

	return (
		<>
			<Menu withinPortal shadow="lg" onClose={onContextMenuClose}>
				<Menu.ContextMenu disabled={contextMenuDisabled}>
					<Typography
						className={styles.typography}
						onContextMenu={handleContextMenu}>
						<LexicalExtensionComposer
							extension={editorExtension}
							contentEditable={null}>
							<Box className={styles.anchor}>
								<ContentEditable
									className={styles["content-editable"]}
									inputMode={
										suppressKeyboard ? "none" : undefined
									}
									spellCheck={spellCheck}
									aria-label="Rich text editor"
									aria-placeholder={placeholder}
									placeholder={
										<Text
											className={styles.placeholder}
											c="dimmed">
											{placeholder}
										</Text>
									}
								/>
								<SlashMenuPlugin />
								<CodeLanguagePlugin />
								<EquationEditingPlugin />
								<HighlightPlugin />
								<ImagePlugin />
								<LinkClickPlugin
									onContextMenuLink={handleContextMenuLink}
								/>
								{onHighlightCreated && (
									<HighlightCreatedListener
										onHighlightCreated={onHighlightCreated}
									/>
								)}
								{children}
							</Box>
						</LexicalExtensionComposer>
					</Typography>
				</Menu.ContextMenu>
				{!contextMenuDisabled && (
					<Menu.Dropdown>
						{contextMenuLink && (
							<LinkMenuItems
								link={contextMenuLink}
								onEdit={() => setEditedLink(contextMenuLink)}
							/>
						)}
						{contextMenuLink && contextMenuItems && (
							<Menu.Divider />
						)}
						{contextMenuItems}
					</Menu.Dropdown>
				)}
			</Menu>
			{editedLink && (
				<EditLinkModal
					link={editedLink}
					onClose={() => setEditedLink(null)}
				/>
			)}
		</>
	);
}
