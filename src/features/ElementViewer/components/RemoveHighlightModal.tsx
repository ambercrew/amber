import { Text } from "@mantine/core";
import ConfirmModal from "../../../components/AppModal/ConfirmModal";
import { ElementId } from "../../../types/elements/elementId";

interface RemoveHighlightModalProps {
	/** The elements the removal would trash; `null` while nothing awaits confirmation. */
	removal: { elementIds: ElementId[]; underCount: number } | null;
	onConfirm: () => void;
	onClose: () => void;
}

export default function RemoveHighlightModal({
	removal,
	onConfirm,
	onClose,
}: RemoveHighlightModalProps) {
	const count = removal?.elementIds.length ?? 0;
	const underCount = removal?.underCount ?? 0;

	return (
		<ConfirmModal
			opened={removal !== null}
			title="Remove highlight"
			confirmLabel="Remove"
			confirmColor="red"
			onConfirm={onConfirm}
			onClose={onClose}>
			<Text>
				{count === 1
					? "1 element created from this highlight"
					: `${count} elements created from these highlights`}
				{underCount > 0 &&
					`, and ${underCount} under ${count === 1 ? "it" : "them"},`}{" "}
				will be moved to the trash, where you can restore{" "}
				{count + underCount === 1 ? "it" : "them"} until purged.
			</Text>
		</ConfirmModal>
	);
}
