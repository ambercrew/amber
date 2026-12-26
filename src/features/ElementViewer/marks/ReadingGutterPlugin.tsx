import { useEffect, useState } from "react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import BlockLevelBox from "../../../components/Editor/plugins/BlockLevelBox";
import { MarkSlot } from "../../../types/elements/learningAssetMark";
import GutterMarkers from "./GutterMarkers";
import { useGutterWidth } from "./useGutterWidth";

export interface MarkBlock {
	slot: MarkSlot;
	/** Index of the anchored block among the editor root's children. */
	block: number;
}

interface ReadingGutterPluginProps {
	/** Index of the block the read point is on, if it's in this split. */
	readPointBlock?: number;
	marks: MarkBlock[];
	/** Blurs the markers like the text beside them. */
	blurred?: boolean;
}

/** The read point and numbered mark markers in the gutter beside the blocks they're on in this split. Clicking a mark goes to it. */
export default function ReadingGutterPlugin({
	readPointBlock,
	marks,
	blurred = false,
}: ReadingGutterPluginProps) {
	const [editor] = useLexicalComposerContext();
	const [anchor, setAnchor] = useState<HTMLElement | null>(null);
	useEffect(
		() =>
			editor.registerRootListener(root =>
				setAnchor(root?.parentElement ?? null),
			),
		[editor],
	);
	const gutterWidth = useGutterWidth(anchor);

	const slotsByBlock = new Map<number, MarkSlot[]>();
	if (readPointBlock !== undefined) slotsByBlock.set(readPointBlock, []);
	for (const { slot, block } of marks) {
		slotsByBlock.set(block, [...(slotsByBlock.get(block) ?? []), slot]);
	}

	return [...slotsByBlock].map(([block, slots]) => (
		<BlockLevelBox key={block} block={block}>
			<GutterMarkers
				top={0}
				gutterWidth={gutterWidth}
				readPoint={block === readPointBlock}
				slots={slots}
				blurred={blurred}
			/>
		</BlockLevelBox>
	));
}
