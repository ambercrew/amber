import SearchHighlightOverlay from "../../../../../components/Editor/plugins/SearchHighlightPlugin/SearchHighlightOverlay";
import { textBlurStyle } from "../../../utils/blurredTextStyle";
import { useReaderCore } from "../../core/readerCoreContext";
import { useCollect } from "./collectContext";

/** Paints the collected pieces over the text, never in it, so the source is saved without them; they blur along with it. */
export default function CollectOverlay() {
	const { textBlurred } = useReaderCore();
	return (
		<SearchHighlightOverlay
			registry={useCollect().ranges}
			variant="collected"
			boxStyle={textBlurStyle(textBlurred)}
		/>
	);
}
