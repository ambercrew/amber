import { CSSProperties } from "react";
import SearchHighlightOverlay from "../../../components/Editor/plugins/SearchHighlightPlugin/SearchHighlightOverlay";
import { CollectHost } from "./collectHost";

/** Paints a view's collected pieces over its text, never in it, so the source is saved without them. */
export default function CollectedPiecesOverlay({
	ranges,
	boxStyle,
}: Pick<CollectHost, "ranges"> & { boxStyle?: CSSProperties }) {
	return (
		<SearchHighlightOverlay
			registry={ranges}
			variant="collected"
			boxStyle={boxStyle}
		/>
	);
}
