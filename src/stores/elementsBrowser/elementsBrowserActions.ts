import { AppDispatch } from "../store";
import { browserReset } from "./elementsBrowserReducer";
import {
	EMPTY_BROWSER_SEARCH,
	saveBrowserSearch,
} from "./elementsBrowserStorage";

/** Forgets the Browser's search, as its tags, sources and saved searches belong to one database. */
export function resetElementsBrowser() {
	return function (dispatch: AppDispatch): void {
		saveBrowserSearch(EMPTY_BROWSER_SEARCH);
		dispatch(browserReset());
	};
}
