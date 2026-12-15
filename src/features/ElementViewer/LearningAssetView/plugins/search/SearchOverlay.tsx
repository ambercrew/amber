import SearchHighlightOverlay from "../../../../../components/Editor/plugins/SearchHighlightPlugin/SearchHighlightOverlay";
import { textBlurStyle } from "../../../utils/blurredTextStyle";
import { useReaderCore } from "../../core/readerCoreContext";

/** Paints the matches over the text, blurring along with it. */
export default function SearchOverlay() {
	const { textBlurred } = useReaderCore();
	return <SearchHighlightOverlay boxStyle={textBlurStyle(textBlurred)} />;
}
