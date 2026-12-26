import { useState } from "react";
import { Button, Group } from "@mantine/core";
import AppModal from "../AppModal/AppModal";
import AutosizeTextInput from "../AutosizeTextInput/AutosizeTextInput";
import useApi from "../../hooks/useApi";

interface SaveSavedQueryModalProps {
	opened: boolean;
	onClose: () => void;
	/** Rejects when it fails, which keeps the modal open with the error. */
	onConfirm: (name: string) => Promise<void>;
}

function SaveSavedQueryModal({
	opened,
	onClose,
	onConfirm,
}: SaveSavedQueryModalProps) {
	const { callApi, isSendingRequest, errorMessage, clearErrorMessage } =
		useApi();
	const [name, setName] = useState("");

	// Not while saving, or a failure would go unseen.
	function handleClose() {
		if (!isSendingRequest) onClose();
	}

	function handleConfirm() {
		const trimmed = name.trim();
		if (!trimmed || isSendingRequest) return;
		clearErrorMessage();
		void callApi(async () => {
			await onConfirm(trimmed);
			onClose();
		});
	}

	return (
		<AppModal
			opened={opened}
			onClose={handleClose}
			title="Save query"
			onExitTransitionEnd={() => {
				setName("");
				clearErrorMessage();
			}}>
			<AutosizeTextInput
				// The modal's focus trap focuses it on open.
				data-autofocus
				placeholder="Query name"
				value={name}
				error={errorMessage}
				onChange={e => setName(e.currentTarget.value)}
				onKeyDown={e => {
					if (e.key === "Enter") handleConfirm();
				}}
			/>
			<Group justify="flex-end" gap="xs" mt="sm">
				<Button
					variant="default"
					onClick={handleClose}
					disabled={isSendingRequest}>
					Cancel
				</Button>
				<Button
					onClick={handleConfirm}
					disabled={!name.trim()}
					loading={isSendingRequest}>
					Save
				</Button>
			</Group>
		</AppModal>
	);
}

export default SaveSavedQueryModal;
