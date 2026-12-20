import { $createParagraphNode, $getRoot } from "lexical";
import BuildOcclusionCardContentsEventDto from "../../../api/imageOcclusion/events/buildOcclusionCardContentsEvent";
import { $createImageNode } from "../../../components/Editor/plugins/ImagePlugin/ImageNode";
import { runHeadless } from "../../../components/Editor/lexicalJsonConversion";

/** Each requested occlusion card's text: the image quizzing its target, then an empty paragraph for notes. */
export function buildOcclusionCardContents({
	occlusionId,
	src,
	altText,
	targetKeys,
}: BuildOcclusionCardContentsEventDto): Record<string, string> {
	const cardText = (targetKey: string) =>
		runHeadless(() => {
			const image = $createImageNode({
				src,
				altText,
				occlusionId,
				occlusionTarget: { targetKey, revealed: false },
			});
			$getRoot()
				.clear()
				.append(
					$createParagraphNode().append(image),
					$createParagraphNode(),
				);
		});
	return Object.fromEntries(targetKeys.map(key => [key, cardText(key)]));
}
