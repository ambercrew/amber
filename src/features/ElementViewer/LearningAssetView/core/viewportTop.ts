import { HEADROOM_FIXED_AT } from "../../../../config/layout";
import { safeAreaTopInPx } from "../../../../utils/safeArea";
import { headerSpaceInPx } from "../../utils/headerSpace";
import { LEARNING_ASSET_VIEWPORT_TOP_OFFSET_IN_PX } from "./learningAssetViewConstants";

/** Viewport y where the visible text starts: below the header while it's shown (always within `HEADROOM_FIXED_AT`), else the scroller's top, below the title bar or a phone's status bar. */
export function viewportTop(
	scrollElement: HTMLElement | null,
	headerShown: boolean,
): number {
	if (!scrollElement) return LEARNING_ASSET_VIEWPORT_TOP_OFFSET_IN_PX;
	const { top } = scrollElement.getBoundingClientRect();
	if (!headerShown && scrollElement.scrollTop > HEADROOM_FIXED_AT)
		return top + safeAreaTopInPx();
	return top + headerSpaceInPx(scrollElement);
}
