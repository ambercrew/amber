import { useState } from "react";
import { TextInput } from "@mantine/core";
import ConfirmModal from "../../../AppModal/ConfirmModal";
import { type LinkTarget, setLinkUrl } from "./linkTarget";

interface EditLinkModalProps {
	link: LinkTarget;
	onClose: () => void;
}

/** Changes a link's address; its text is edited in place. */
export function EditLinkModal({ link, onClose }: EditLinkModalProps) {
	const [url, setUrl] = useState(link.url);
	const isEmpty = url.trim() === "";

	const save = () => setLinkUrl(link, url);

	return (
		<ConfirmModal
			opened
			title="Edit link"
			confirmLabel="Save"
			confirmDisabled={isEmpty}
			onConfirm={save}
			onClose={onClose}>
			<TextInput
				aria-label="Address"
				placeholder="https://example.com"
				value={url}
				onChange={event => setUrl(event.currentTarget.value)}
				onKeyDown={event => {
					if (event.key !== "Enter" || isEmpty) return;
					event.preventDefault();
					save();
					onClose();
				}}
				data-autofocus
			/>
		</ConfirmModal>
	);
}
