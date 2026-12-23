import useAppSelector from "./useAppSelector";
import { selectStudyStatus } from "../stores/study/studySelectors";
import { SAFE_AREA_BOTTOM } from "../utils/safeArea";

/**
 * The space the main content reserves for the header and footer, as CSS lengths. Fixed variables
 * (not `*-offset`), so hiding them never reflows the content.
 */
export function useChromeSpace() {
	const studying = useAppSelector(selectStudyStatus) === "studying";
	return {
		header: "var(--app-shell-header-height, 0px)",
		footer: `calc(${
			studying ? "var(--app-shell-footer-height, 0px)" : "0px"
		} + ${SAFE_AREA_BOTTOM})`,
	};
}
