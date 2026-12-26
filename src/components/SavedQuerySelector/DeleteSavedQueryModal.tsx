import { Text } from "@mantine/core";
import ConfirmModal from "../AppModal/ConfirmModal";

interface DeleteSavedQueryModalProps {
	opened: boolean;
	savedQueryName: string;
	onConfirm: () => void;
	onClose: () => void;
}

function DeleteSavedQueryModal({
	opened,
	savedQueryName,
	onConfirm,
	onClose,
}: DeleteSavedQueryModalProps) {
	return (
		<ConfirmModal
			opened={opened}
			title="Delete saved query"
			confirmLabel="Delete"
			confirmColor="red"
			onConfirm={onConfirm}
			onClose={onClose}>
			<Text>
				&quot;{savedQueryName}&quot; will be permanently deleted. This
				cannot be undone.
			</Text>
		</ConfirmModal>
	);
}

export default DeleteSavedQueryModal;
