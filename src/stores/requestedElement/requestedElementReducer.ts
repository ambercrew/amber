import { createSlice, PayloadAction } from "@reduxjs/toolkit";
import { ElementId } from "../../types/elements/elementId";
import { setCurrentElement } from "../elements/elementsReducer";

export interface RequestedElementState {
	/** The last element asked to open: what loads for any other came too late to show. */
	elementId: ElementId | null;
}

const initialState: RequestedElementState = { elementId: null };

const requestedElementSlice = createSlice({
	name: "requestedElement",
	initialState,
	reducers: {
		elementRequested: (state, action: PayloadAction<ElementId>) => {
			state.elementId = action.payload;
		},
		/** It failed to load, so the element still open can reload again. */
		elementRequestFailed: (state, action: PayloadAction<ElementId>) => {
			if (state.elementId?.id === action.payload.id)
				state.elementId = null;
		},
	},
	extraReducers: builder =>
		builder.addCase(setCurrentElement, (state, { payload }) => {
			// Closed, so one still loading mustn't open.
			if (!payload) state.elementId = null;
		}),
});

export default requestedElementSlice.reducer;

export const { elementRequested, elementRequestFailed } =
	requestedElementSlice.actions;
