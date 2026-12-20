import { CardContent } from "../../../types/elements/cardContent";
import BasicCardView from "./BasicCardView";
import { CardViewProps } from "./cardViewProps";
import ClozeCardView from "./ClozeCardView";
import OcclusionCardView from "./OcclusionCardView";

/** Picks the card type's renderer; a new type fails to compile here until it has one. */
export default function CardContentView({
	content,
	...props
}: CardViewProps<CardContent>): React.JSX.Element {
	switch (content.type) {
		case "basic":
			return <BasicCardView content={content} {...props} />;
		case "cloze":
			return <ClozeCardView content={content} {...props} />;
		case "imageOcclusion":
			return <OcclusionCardView content={content} {...props} />;
	}
}
