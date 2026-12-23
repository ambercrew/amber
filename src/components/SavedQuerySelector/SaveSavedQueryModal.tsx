import { useState } from "react";
import { Button, Group } from "@mantine/core";
import AppModal from "../AppModal/AppModal";
import AutosizeTextInput from "../AutosizeTextInput/AutosizeTextInput";

interface SaveSavedQueryModalProps {
	opened: boolean;
	onClose: () => void;
	onConfirm: (name: string) => void;
}

function SaveSavedQueryModal({
	opened,
	onClose,
	onConfirm,
}: SaveSavedQueryModalProps) {
	const [name, setName] = useState("");

	function handleConfirm() {
		const trimmed = name.trim();
		if (trimmed) onConfirm(trimmed);
		onClose();
	}

	return (
		<AppModal
			opened={opened}
			onClose={onClose}
			title="Save query"
			onExitTransitionEnd={() => setName("")}>
			<AutosizeTextInput
				// The modal's focus trap focuses it on open.
				data-autofocus
				placeholder="Query name"
				value={name}
				onChange={e => setName(e.currentTarget.value)}
				onKeyDown={e => {
					if (e.key === "Enter") handleConfirm();
				}}
			/>
			<Group justify="flex-end" gap="xs" mt="sm">
				<Button variant="default" onClick={onClose}>
					Cancel
				</Button>
				<Button onClick={handleConfirm} disabled={!name.trim()}>
					Save
				</Button>
			</Group>
		</AppModal>
	);
}

export default SaveSavedQueryModal;
