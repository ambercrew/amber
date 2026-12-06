import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { useReaderCore, useSplit } from "../../core/readerCoreContext";
import { useBlurredText } from "../../core/useBlurredText";
import RecallCheckpointSlot from "./RecallCheckpointSlot";
import { useRecallCheckpointsContext } from "./recallCheckpointsContext";
import RecallGutter from "./RecallGutter";

/** This split's checkpoints, below the sections ending in it, the blur they put on its text and their gutter markers. */
export default function RecallCheckpointsSplitPlugin() {
	const seq = useSplit();
	const [editor] = useLexicalComposerContext();
	const { textBlurred } = useReaderCore();
	const { sections, gutterPoints } = useRecallCheckpointsContext();

	useBlurredText(editor, textBlurred);

	return (
		<>
			<RecallGutter
				seq={seq}
				points={gutterPoints.filter(
					({ position }) => position.split === seq,
				)}
			/>
			{sections
				.filter(section => section.end.split === seq)
				.map(section => (
					<RecallCheckpointSlot key={section.key} section={section} />
				))}
		</>
	);
}
