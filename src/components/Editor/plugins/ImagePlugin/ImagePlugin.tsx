import { useEffect } from "react";
import { Alert } from "@mantine/core";
import { ErrorIcon } from "../../../../config/icons";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { DRAG_DROP_PASTE } from "@lexical/rich-text";
import {
	isMimeType,
	mediaFileReader,
	$wrapNodeInElement,
} from "@lexical/utils";
import {
	$insertNodes,
	$isRootOrShadowRoot,
	COMMAND_PRIORITY_EDITOR,
	COMMAND_PRIORITY_HIGH,
	COMMAND_PRIORITY_LOW,
	$createParagraphNode,
	type LexicalEditor,
	mergeRegister,
	PASTE_COMMAND,
	SELECTION_INSERT_CLIPBOARD_NODES_COMMAND,
} from "lexical";
import {
	$createImageNode,
	$detachImageOcclusions,
	ImageNode,
} from "./ImageNode";
import { INSERT_IMAGE_COMMAND } from "./imageCommands";
import { createAsset } from "../../../../api/assets/api/assetsApi";
import {
	getPastedImageFiles,
	hasTextItem,
	readClipboardImage,
} from "../../../../utils/pastedImages";
import useApi, { type CallApiFn } from "../../../../hooks/useApi";

const ACCEPTABLE_IMAGE_TYPES = [
	"image/png",
	"image/jpeg",
	"image/gif",
	"image/webp",
	"image/svg+xml",
	"image/heic",
	"image/heif",
];

export function ImagePlugin() {
	const [editor] = useLexicalComposerContext();
	const { errorMessage, callApi, clearErrorMessage } = useApi();

	useEffect(() => {
		if (!editor.hasNodes([ImageNode])) {
			throw new Error("ImagePlugin: ImageNode not registered in editor");
		}

		return mergeRegister(
			editor.registerCommand(
				INSERT_IMAGE_COMMAND,
				payload => {
					const imageNode = $createImageNode(payload);
					$insertNodes([imageNode]);
					if ($isRootOrShadowRoot(imageNode.getParentOrThrow())) {
						$wrapNodeInElement(
							imageNode,
							$createParagraphNode,
						).selectEnd();
					}
					return true;
				},
				COMMAND_PRIORITY_EDITOR,
			),
			editor.registerCommand(
				PASTE_COMMAND,
				event => {
					if (!("clipboardData" in event)) return false;
					const items = (event as ClipboardEvent).clipboardData
						?.items;
					if (!items) return false;

					const files = getPastedImageFiles(items);
					if (files.length > 0) {
						event.preventDefault();
						void insertImageFiles(editor, callApi, files);
						return true;
					}

					if (!hasTextItem(items)) {
						event.preventDefault();
						void insertImageFromNativeClipboard(editor, callApi);
						return true;
					}

					return false;
				},
				COMMAND_PRIORITY_HIGH,
			),
			// A pasted copy would edit, or stay masked by, the original's occlusion.
			editor.registerCommand(
				SELECTION_INSERT_CLIPBOARD_NODES_COMMAND,
				({ nodes }) => {
					$detachImageOcclusions(nodes);
					return false;
				},
				COMMAND_PRIORITY_HIGH,
			),
			editor.registerCommand(
				DRAG_DROP_PASTE,
				files => {
					void insertImageFiles(editor, callApi, files);
					return true;
				},
				COMMAND_PRIORITY_LOW,
			),
		);
	}, [editor, callApi]);

	if (!errorMessage) return null;
	return (
		<Alert
			color="red"
			icon={<ErrorIcon />}
			title="Couldn't store the image"
			withCloseButton
			onClose={clearErrorMessage}>
			{errorMessage}
		</Alert>
	);
}

// Stores the image before inserting it, so base64 never enters the document and autosaves don't resend it.
async function insertStoredImage(
	editor: LexicalEditor,
	callApi: CallApiFn,
	dataUri: string,
	altText: string,
) {
	const asset = await callApi(() => createAsset({ dataUri }));
	if (!asset) return;
	editor.dispatchCommand(INSERT_IMAGE_COMMAND, { altText, src: asset.src });
}

async function insertImageFiles(
	editor: LexicalEditor,
	callApi: CallApiFn,
	files: File[],
) {
	let filesResult: Awaited<ReturnType<typeof mediaFileReader>>;
	try {
		filesResult = await mediaFileReader(files, ACCEPTABLE_IMAGE_TYPES);
	} catch {
		// A file failed to decode; nothing to paste.
		return;
	}
	for (const { file, result } of filesResult) {
		if (isMimeType(file, ACCEPTABLE_IMAGE_TYPES)) {
			await insertStoredImage(editor, callApi, result, file.name);
		}
	}
}

async function insertImageFromNativeClipboard(
	editor: LexicalEditor,
	callApi: CallApiFn,
) {
	const src = await readClipboardImage();
	if (src) await insertStoredImage(editor, callApi, src, "Pasted image");
}
