import { RefObject, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Box } from "@mantine/core";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { RecallSectionDto } from "../../../../../api/recall/dto/recallSectionDto";
import RecallCheckpointCard from "./RecallCheckpointCard";
import { useSpaceAfterBlock } from "./useSpaceAfterBlock";

/** The box's height with the card's own margins, which the absolute slot contains. Rendered at the start of a frame,
 * so the text makes room before it's laid out: `useElementSize` would leave that to a later render. */
function useBoxHeight(boxRef: RefObject<HTMLElement | null>): number {
	const [height, setHeight] = useState(0);
	useEffect(() => {
		const box = boxRef.current;
		if (!box) return;
		let frame = 0;
		const observer = new ResizeObserver(() => {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(() =>
				flushSync(() => setHeight(box.getBoundingClientRect().height)),
			);
		});
		observer.observe(box);
		return () => {
			cancelAnimationFrame(frame);
			observer.disconnect();
		};
	}, [boxRef]);
	return height;
}

/** A checkpoint below its section's last block, in room the block leaves for it. */
export default function RecallCheckpointSlot({
	section,
}: {
	section: RecallSectionDto;
}) {
	const [editor] = useLexicalComposerContext();
	const boxRef = useRef<HTMLDivElement>(null);
	// Zero for a removed checkpoint, whose card renders nothing.
	const height = useBoxHeight(boxRef);
	const placed = useSpaceAfterBlock(
		editor,
		section.end.block,
		height,
		boxRef,
	);

	return (
		<Box
			ref={boxRef}
			pos="absolute"
			left={0}
			right={0}
			style={{
				// Until it has its room, it would cover the text after its section.
				visibility: !placed || height === 0 ? "hidden" : undefined,
				zIndex: 1,
			}}>
			<RecallCheckpointCard section={section} />
		</Box>
	);
}
