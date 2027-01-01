import { notifications } from "@mantine/notifications";
import { $getSelection, $isRangeSelection, LexicalEditor } from "lexical";
import { attachAiPictureAction } from "../../../stores/aiContext/aiContextActions";
import {
	addAiContextSnippet,
	attachingAiPictureEnded,
	attachingAiPictureStarted,
} from "../../../stores/aiContext/aiContextReducer";
import { AppDispatch } from "../../../stores/store";
import { assetSrc } from "../../../utils/assetUrl";
import errorToString from "../../../utils/errorToString";
import { snippetPictureReference } from "../../Ai/utils/snippetPictures";
import { toImageAssetId } from "../../ImageOcclusion/utils/toImageAssetId";
import { $selectionParts, SelectedImage } from "./selectionParts";

/** What the model reads in place of an image that couldn't be attached. */
const LEFT_OUT = "[A picture that isn't attached]";

/**
 * Attaches the editor's selection to the AI chat's next message: its text as a snippet, and its images as pictures
 * the snippet points to. Resolves to whether there was anything to attach.
 */
export function addSelectionToAiContext(editor: LexicalEditor) {
	// Read before anything is awaited, as the selection may move on.
	const parts = editor.getEditorState().read(() => {
		const selection = $getSelection();
		return $isRangeSelection(selection) ? $selectionParts(selection) : [];
	});

	return async (dispatch: AppDispatch): Promise<boolean> => {
		let snippet = "";
		let isEmpty = true;
		const errors: unknown[] = [];
		// Sending waits until the snippet is there too.
		dispatch(attachingAiPictureStarted());
		try {
			for (const part of parts) {
				if (typeof part === "string") {
					snippet += part;
					isEmpty &&= part.trim() === "";
					continue;
				}
				try {
					snippet += snippetPictureReference(
						await dispatch(attachImage(part)),
					);
					isEmpty = false;
				} catch (error) {
					snippet += LEFT_OUT;
					errors.push(error);
				}
			}
			if (!isEmpty) dispatch(addAiContextSnippet(snippet));
		} finally {
			dispatch(attachingAiPictureEnded());
		}
		// The menu has no inline spot for the error.
		if (errors.length > 0)
			notifications.show({
				color: "red",
				message: errorToString(errors[0]),
			});
		return !isEmpty;
	};
}

function attachImage({ src }: SelectedImage) {
	return async (dispatch: AppDispatch) => {
		// Downloaded first when it's still on the web.
		const id = await toImageAssetId(src);
		return dispatch(attachAiPictureAction(assetSrc(id)));
	};
}
