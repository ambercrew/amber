import { createSlice, PayloadAction } from "@reduxjs/toolkit";
import { ViewPosition } from "../../types/elements/viewPosition";

// Enough for a long session of following links; the oldest go first.
const MAX_SAVED_POSITIONS = 200;

export interface LinkHistoryState {
	/** Where a learning asset was left, by its history entry's `location.key`, for back and forward to return to. */
	positions: Record<string, ViewPosition>;
}

const initialState: LinkHistoryState = { positions: {} };

const linkHistorySlice = createSlice({
	name: "linkHistory",
	initialState,
	reducers: {
		linkHistoryPositionSaved: (
			state,
			action: PayloadAction<{ key: string; position: ViewPosition }>,
		) => {
			const { key, position } = action.payload;
			// Deleted first, so a resaved entry counts as the newest.
			delete state.positions[key];
			state.positions[key] = position;
			const keys = Object.keys(state.positions);
			for (const old of keys.slice(0, keys.length - MAX_SAVED_POSITIONS))
				delete state.positions[old];
		},
	},
});

export default linkHistorySlice.reducer;

export const { linkHistoryPositionSaved } = linkHistorySlice.actions;
