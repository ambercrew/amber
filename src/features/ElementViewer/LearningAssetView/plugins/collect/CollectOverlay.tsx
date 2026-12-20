import CollectedPiecesOverlay from "../../../collect/CollectedPiecesOverlay";
import { textBlurStyle } from "../../../utils/blurredTextStyle";
import { useReaderCore } from "../../core/readerCoreContext";
import { useCollect } from "./collectContext";

/** Paints the collected pieces, which blur along with the text. */
export default function CollectOverlay() {
	const { textBlurred } = useReaderCore();
	return (
		<CollectedPiecesOverlay
			ranges={useCollect().ranges}
			boxStyle={textBlurStyle(textBlurred)}
		/>
	);
}
