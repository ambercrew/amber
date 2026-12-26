import { Text } from "@mantine/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import ConfirmModal from "../AppModal/ConfirmModal";

interface OpenLinkModalProps {
	/** The link to confirm, or `null` while there's none. */
	url: string | null;
	onClose: () => void;
}

/** Asks before a link leaves the app, then opens it in the default browser. */
function OpenLinkModal({ url, onClose }: OpenLinkModalProps) {
	return (
		<ConfirmModal
			opened={url !== null}
			title="Open link"
			confirmLabel="Open"
			onConfirm={() => {
				if (url) void openUrl(url);
			}}
			onClose={onClose}>
			<Text style={{ overflowWrap: "break-word" }}>{url}</Text>
		</ConfirmModal>
	);
}

export default OpenLinkModal;
