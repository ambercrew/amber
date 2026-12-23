import { createSlice, PayloadAction } from "@reduxjs/toolkit";
import type { VirtualItem } from "@tanstack/react-virtual";
import { SearchElementResultDto } from "../../api/search/dto/searchElementResultDto";
import { SearchSortDto } from "../../api/search/dto/searchSortDto";
import { ElementFilter } from "../../api/savedSearches/dto/elementFilter";
import { SearchResultColumn } from "../../components/SearchResultsTable/searchResultColumns";
import { ElementId } from "../../types/elements/elementId";
import {
	EMPTY_BROWSER_SEARCH,
	loadBrowserSearch,
	SavedBrowserSearch,
} from "./elementsBrowserStorage";

/** The Browser as it was left, for coming back to it. */
export interface ElementsBrowserState extends SavedBrowserSearch {
	selectedIds: ElementId[];
	/** Shown on coming back until a new search finishes; `null` before the first one. */
	results: SearchElementResultDto[] | null;
	scrollTop: number;
	/** The heights of the rows measured so far, which `scrollTop` depends on. */
	rowMeasurements: VirtualItem[];
	/** Counts the resets, so a Browser still open during one can't bring back where it was. */
	resets: number;
}

/** What a Browser reports on closing, with the `resets` it was opened at. */
interface Left<T> {
	resets: number;
	value: T;
}

const elementsBrowserSlice = createSlice({
	name: "elementsBrowser",
	initialState: (): ElementsBrowserState => ({
		...loadBrowserSearch(),
		selectedIds: [],
		results: null,
		scrollTop: 0,
		rowMeasurements: [],
		resets: 0,
	}),
	reducers: {
		/** Also clears the selection, which was made among other results. */
		browserFiltersChanged: (
			state,
			action: PayloadAction<ElementFilter[]>,
		) => {
			state.filters = action.payload;
			state.selectedIds = [];
		},
		browserSortChanged: (state, action: PayloadAction<SearchSortDto>) => {
			state.sort = action.payload;
		},
		browserColumnsChanged: (
			state,
			action: PayloadAction<SearchResultColumn[]>,
		) => {
			state.columns = action.payload;
		},
		browserSavedSearchLoaded: (
			state,
			action: PayloadAction<string | null>,
		) => {
			state.loadedSavedSearchId = action.payload;
		},
		browserSelectionChanged: (
			state,
			action: PayloadAction<ElementId[]>,
		) => {
			state.selectedIds = action.payload;
		},
		browserLeft: (state, action: PayloadAction<Left<number>>) => {
			if (action.payload.resets !== state.resets) return;
			state.scrollTop = action.payload.value;
		},
		browserResultsLeft: (
			state,
			action: PayloadAction<Left<SearchElementResultDto[]>>,
		) => {
			if (action.payload.resets !== state.resets) return;
			state.results = action.payload.value;
		},
		browserRowsLeft: (
			state,
			action: PayloadAction<Left<VirtualItem[]>>,
		) => {
			if (action.payload.resets !== state.resets) return;
			state.rowMeasurements = action.payload.value;
		},
		browserReset: state => ({
			...EMPTY_BROWSER_SEARCH,
			selectedIds: [],
			results: null,
			scrollTop: 0,
			rowMeasurements: [],
			resets: state.resets + 1,
		}),
	},
});

export default elementsBrowserSlice.reducer;

export const {
	browserFiltersChanged,
	browserSortChanged,
	browserColumnsChanged,
	browserSavedSearchLoaded,
	browserSelectionChanged,
	browserLeft,
	browserResultsLeft,
	browserRowsLeft,
	browserReset,
} = elementsBrowserSlice.actions;
