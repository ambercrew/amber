import { useEffect, useRef, useState } from "react";
import { Button, Group } from "@mantine/core";
import AppModal from "../AppModal/AppModal";
import AutosizeTextInput from "../AutosizeTextInput/AutosizeTextInput";
import useApi from "../../hooks/useApi";

interface RenameSavedQueryModalProps {
	opened: boolean;
	initialName: string;
	onClose: () => void;
	/** Rejects when it fails, which keeps the modal open with the error. */
	onConfirm: (newName: string) => Promise<void>;
}

function RenameSavedQueryModal({
	opened,
	initialName,
	onClose,
	onConfirm,
}: RenameSavedQueryModalProps) {
	const { callApi, isSendingRequest, errorMessage, clearErrorMessage } =
		useApi();
	const [name, setName] = useState(initialName);
	const inputRef = useRef<HTMLTextAreaElement>(null);

	// Mounted already open, so there's no enter transition to focus from; `data-autofocus` steers Mantine's
	// FocusTrap to the input instead of the close button, and we select the text once it's focused.
	useEffect(() => {
		const id = setTimeout(() => inputRef.current?.select(), 0);
		return () => clearTimeout(id);
	}, []);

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
			title="Rename query"
			onExitTransitionEnd={() => {
				setName(initialName);
				clearErrorMessage();
			}}>
			<AutosizeTextInput
				ref={inputRef}
				data-autofocus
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
					Rename
				</Button>
			</Group>
		</AppModal>
	);
}

export default RenameSavedQueryModal;
