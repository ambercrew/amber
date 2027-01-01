import { RootState } from "../store";

export const selectAiContextSnippets = (state: RootState) => state.ai.snippets;

export const selectAiContextPictures = (state: RootState) => state.ai.pictures;

export const selectIsAttachingAiPicture = (state: RootState) =>
	state.ai.attachingPictures > 0;

export const selectPendingAiPrompt = (state: RootState) =>
	state.ai.pendingPrompt;

export const selectPendingAiPromptElementId = (state: RootState) =>
	state.ai.pendingPromptElementId;

export const selectAiViewedBlocks = (state: RootState) => state.ai.viewedBlocks;
