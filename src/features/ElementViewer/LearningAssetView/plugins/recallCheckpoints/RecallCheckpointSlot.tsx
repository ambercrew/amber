import { Box } from "@mantine/core";
import { useElementSize } from "@mantine/hooks";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { RecallSectionDto } from "../../../../../api/recall/dto/recallSectionDto";
import RecallCheckpointCard from "./RecallCheckpointCard";
import { useSpaceAfterBlock } from "./useSpaceAfterBlock";

// The border box takes in the card's own margins, as the absolute slot contains them.
const MEASURED_BOX = { box: "border-box" } as const;

/** A checkpoint below its section's last block, in room the block leaves for it. */
export default function RecallCheckpointSlot({
	section,
}: {
	section: RecallSectionDto;
}) {
	const [editor] = useLexicalComposerContext();
	// Zero for a removed checkpoint, whose card renders nothing.
	const { ref, height } = useElementSize(MEASURED_BOX);
	const top = useSpaceAfterBlock(editor, section.end.block, height);

	return (
		<Box
			ref={ref}
			pos="absolute"
			left={0}
			right={0}
			top={top ?? 0}
			style={{
				// Until it has its room, it would cover the text after its section.
				visibility: top === null || height === 0 ? "hidden" : undefined,
				zIndex: 1,
			}}>
			<RecallCheckpointCard section={section} />
		</Box>
	);
}
