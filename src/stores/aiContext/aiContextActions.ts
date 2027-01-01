import { attachAiPicture } from "../../api/aiIntegration/api/aiApi";
import { svgToPng } from "../../utils/svgToPng";
import { throwErrors } from "../../utils/throwErrors";
import { AppDispatch, RootState } from "../store";
import {
	addAiContextPicture,
	AiContextState,
	attachingAiPictureEnded,
	attachingAiPictureStarted,
	MAX_AI_PICTURES,
	restoreAiContext,
} from "./aiContextReducer";
import { selectAiContextPictures } from "./aiContextSelectors";

/**
 * Attaches the pictures to the AI chat's next message, which waits for them from now on. Each source reads one as
 * a `data:` URI, or `null` when there's none. One that fails doesn't stop the rest; the errors are thrown last.
 */
export function attachAiPicturesAction(
	sources: (() => Promise<string | null>)[],
) {
	return async (dispatch: AppDispatch) => {
		const errors: unknown[] = [];
		dispatch(attachingAiPictureStarted());
		try {
			for (const read of sources) {
				try {
					const src = await read();
					if (src !== null)
						await dispatch(attachAiPictureAction(src));
				} catch (error) {
					errors.push(error);
				}
			}
		} finally {
			dispatch(attachingAiPictureEnded());
		}
		throwErrors(errors);
	};
}

/** Attaches a picture, given as a `data:` URI or an asset's `src`, to the AI chat's next message, as the asset returned. */
export function attachAiPictureAction(src: string) {
	return async (dispatch: AppDispatch, getState: () => RootState) => {
		const checkRoom = (assetId?: string) => {
			const pictures = selectAiContextPictures(getState());
			const isAttached =
				assetId !== undefined && pictures.includes(assetId);
			if (!isAttached && pictures.length >= MAX_AI_PICTURES)
				throw new Error(
					`You can send up to ${MAX_AI_PICTURES} pictures at once.`,
				);
		};
		checkRoom();
		dispatch(attachingAiPictureStarted());
		try {
			// No provider takes an SVG.
			const assetId = await attachAiPicture({
				src: await svgToPng(src),
			});
			// Again, as others may have been attached meanwhile.
			checkRoom(assetId);
			dispatch(addAiContextPicture(assetId));
			return assetId;
		} finally {
			dispatch(attachingAiPictureEnded());
		}
	};
}

/** Puts back what a prompt that failed was sent with; returns how many pictures added since there was no room for. */
export function restoreAiContextAction(
	context: Pick<AiContextState, "snippets" | "pictures">,
) {
	return (dispatch: AppDispatch, getState: () => RootState) => {
		const added = selectAiContextPictures(getState());
		dispatch(restoreAiContext(context));
		const kept = selectAiContextPictures(getState());
		return added.filter(picture => !kept.includes(picture)).length;
	};
}
