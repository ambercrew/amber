import { useCallback } from "react";
import { OcclusionOverlayProps } from "../../../components/Editor/plugins/ImagePlugin/imageOcclusionOverlayContext";
import { ImageOcclusionIcon } from "../../../config/icons";
import { OcclusionContent } from "../../../types/elements/cardContent";
import { renderOcclusionOverlay } from "../../ImageOcclusion/review/renderOcclusionOverlay";
import { CardSideEditor } from "../components/CardSide";
import { CardViewProps } from "./cardViewProps";
import InPlaceCardView from "./InPlaceCardView";

/** One image, asked with its mask on and answered by lifting it, the image itself never reloading. */
export default function OcclusionCardView(
	props: CardViewProps<OcclusionContent>,
) {
	const { content, onChange, answerHidden, ...editorProps } = props;
	// The review decides whether the mask is lifted, not the side the image was stored for.
	const renderMasks = useCallback(
		({ occlusionId, target }: OcclusionOverlayProps) =>
			renderOcclusionOverlay({
				occlusionId,
				target: target && { ...target, revealed: !answerHidden },
			}),
		[answerHidden],
	);

	return (
		<InPlaceCardView {...props} icon={ImageOcclusionIcon}>
			{findInPage => (
				<CardSideEditor
					{...editorProps}
					editor="main"
					findInPage={findInPage}
					content={content.text}
					onChange={text => onChange({ text })}
					renderOcclusionOverlay={renderMasks}
				/>
			)}
		</InPlaceCardView>
	);
}
