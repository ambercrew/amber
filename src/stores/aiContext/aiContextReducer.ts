import { createSlice, PayloadAction } from "@reduxjs/toolkit";
import { ElementId } from "../../types/elements/elementId";
import { ViewedBlocks } from "../../types/elements/viewedBlocks";

/** As many as the AI is sent at once; keep in step with `MAX_SENT_PICTURES`. */
export const MAX_AI_PICTURES = 10;

export interface AiContextSnippet {
	id: string;
	text: string;
}

export interface AiContextState {
	snippets: AiContextSnippet[];
	/** The asset ids of the pictures the next message is sent with. */
	pictures: string[];
	/** How many more are being prepared, which sending waits for. */
	attachingPictures: number;
	/** Asked from outside the chat (e.g. the editor's menu); the AI panel sends it once shown. */
	pendingPrompt: string | null;
	/** The element the pending prompt is about, sent in place of the open one, which may be another by then. */
	pendingPromptElementId: ElementId | null;
	/** What was on screen when last asked for, as a prompt is sent; not kept up to date. */
	viewedBlocks: (ViewedBlocks & { learningAssetId: string }) | null;
}

const initialState: AiContextState = {
	snippets: [],
	pictures: [],
	attachingPictures: 0,
	pendingPrompt: null,
	pendingPromptElementId: null,
	viewedBlocks: null,
};

const aiSlice = createSlice({
	name: "aiContext",
	initialState,
	reducers: {
		// The same text twice would only repeat itself to the model.
		addAiContextSnippet: (state, action: PayloadAction<string>) => {
			if (state.snippets.some(({ text }) => text === action.payload))
				return;
			state.snippets.push({
				id: crypto.randomUUID(),
				text: action.payload,
			});
		},
		removeAiContextSnippet: (state, action: PayloadAction<string>) => {
			state.snippets = state.snippets.filter(
				snippet => snippet.id !== action.payload,
			);
		},
		attachingAiPictureStarted: state => {
			state.attachingPictures++;
		},
		attachingAiPictureEnded: state => {
			state.attachingPictures--;
		},
		addAiContextPicture: (state, action: PayloadAction<string>) => {
			if (!state.pictures.includes(action.payload))
				state.pictures.push(action.payload);
		},
		removeAiContextPicture: (state, action: PayloadAction<string>) => {
			state.pictures = state.pictures.filter(
				picture => picture !== action.payload,
			);
		},
		requestAiPrompt: {
			reducer: (
				state,
				action: PayloadAction<{
					prompt: string;
					elementId: ElementId | null;
				}>,
			) => {
				state.pendingPrompt = action.payload.prompt;
				state.pendingPromptElementId = action.payload.elementId;
			},
			prepare: (prompt: string, elementId: ElementId | null = null) => ({
				payload: { prompt, elementId },
			}),
		},
		clearPendingAiPrompt: state => {
			state.pendingPrompt = null;
			state.pendingPromptElementId = null;
		},
		viewedBlocksReported: (
			state,
			action: PayloadAction<AiContextState["viewedBlocks"]>,
		) => {
			state.viewedBlocks = action.payload;
		},
		clearAiContext: state => {
			state.snippets = [];
			state.pictures = [];
		},
		/** Puts back what a prompt that failed was sent with, before what was added since, as far as there's room. */
		restoreAiContext: (
			state,
			action: PayloadAction<
				Pick<AiContextState, "snippets" | "pictures">
			>,
		) => {
			const { snippets, pictures } = action.payload;
			state.snippets = [...snippets, ...state.snippets];
			state.pictures = [
				...new Set([...pictures, ...state.pictures]),
			].slice(0, MAX_AI_PICTURES);
		},
	},
});

export default aiSlice.reducer;

export const {
	addAiContextSnippet,
	removeAiContextSnippet,
	attachingAiPictureStarted,
	attachingAiPictureEnded,
	addAiContextPicture,
	removeAiContextPicture,
	requestAiPrompt,
	clearPendingAiPrompt,
	clearAiContext,
	restoreAiContext,
	viewedBlocksReported,
} = aiSlice.actions;
