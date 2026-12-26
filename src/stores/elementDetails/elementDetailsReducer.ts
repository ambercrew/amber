import { createSlice, PayloadAction } from "@reduxjs/toolkit";
import { ElementDetailsResponseDto } from "../../api/elements/dto/elementDetailsDto";
import { ElementId } from "../../types/elements/elementId";

export interface ElementDetailsState {
	elementId: ElementId | null;
	details: ElementDetailsResponseDto | null;
}

const initialState: ElementDetailsState = {
	elementId: null,
	details: null,
};

const elementDetailsSlice = createSlice({
	name: "elementDetails",
	initialState,
	reducers: {
		setElementDetails: (
			state,
			action: PayloadAction<{
				elementId: ElementId;
				details: ElementDetailsResponseDto;
			}>,
		) => {
			state.elementId = action.payload.elementId;
			state.details = action.payload.details;
		},
	},
});

export default elementDetailsSlice.reducer;

export const { setElementDetails } = elementDetailsSlice.actions;
