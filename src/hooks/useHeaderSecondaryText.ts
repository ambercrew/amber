import { useLayoutEffect } from "react";
import { headerSecondaryTextChanged } from "../stores/app/appReducer";
import { SecondaryTextProps } from "../components/SecondaryText/SecondaryText";
import useAppDispatch from "./useAppDispatch";

/** Shows a detail after the page's title in the app header while the calling page is open; none without `text`. */
export function useHeaderSecondaryText({
	text,
	shortText,
	loading,
}: Partial<SecondaryTextProps>): void {
	const dispatch = useAppDispatch();
	// A layout effect, so the next page's title never shows with this one's detail.
	useLayoutEffect(() => {
		if (text === undefined) return;
		dispatch(headerSecondaryTextChanged({ text, shortText, loading }));
		return () => void dispatch(headerSecondaryTextChanged(null));
	}, [dispatch, text, shortText, loading]);
}
