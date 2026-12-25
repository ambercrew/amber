import { Button, Group, Text } from "@mantine/core";
import useAppSelector from "../../../hooks/useAppSelector";
import { selectCanRemoveHighlightsOf } from "../../../stores/collectedPieces/collectedPiecesSelectors";
import { ElementId } from "../../../types/elements/elementId";

interface ElementCreatedMessageProps {
	message: string;
	/** The element it was made from, whose open view Undo needs to remove the highlights. */
	source: ElementId;
	onOpen: () => void;
	onUndo: () => void;
}

/** A notification's text for an element just made, with Open and, while its source can remove its highlights, Undo. */
export default function ElementCreatedMessage({
	message,
	source,
	onOpen,
	onUndo,
}: ElementCreatedMessageProps) {
	const canUndo = useAppSelector(state =>
		selectCanRemoveHighlightsOf(state, source),
	);
	return (
		<Group justify="space-between" wrap="nowrap">
			<Text size="sm">{message}</Text>
			<Group gap="xs" wrap="nowrap">
				<Button size="compact-sm" variant="subtle" onClick={onOpen}>
					Open
				</Button>
				{canUndo && (
					<Button size="compact-sm" variant="subtle" onClick={onUndo}>
						Undo
					</Button>
				)}
			</Group>
		</Group>
	);
}
