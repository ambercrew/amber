import { ActionIcon } from "@mantine/core";
import { commandIcon } from "../../../commands/commandIcon";
import { useRunCommand } from "../../../commands/useRunCommand";
import useAppSelector from "../../../hooks/useAppSelector";
import { selectIsSyncing } from "../../../stores/sync/syncSelectors";
import {
	selectIsSignedIn,
	selectUserInformation,
} from "../../../stores/user/userSelectors";
import AppTooltip from "../../../components/AppTooltip/AppTooltip";
import { SYNC_SHORTCUT } from "../../../config/shortcuts";

function SyncButton() {
	const run = useRunCommand();
	const isSyncing = useAppSelector(selectIsSyncing);
	const isSignedIn = useAppSelector(selectIsSignedIn);
	const isEmailVerified = useAppSelector(
		state => selectUserInformation(state)?.isEmailVerified,
	);

	if (!isSignedIn || !isEmailVerified) return null;

	return (
		<AppTooltip
			label={isSyncing ? "Syncing..." : "Sync"}
			shortcut={SYNC_SHORTCUT}>
			<ActionIcon
				variant="subtle"
				color="gray"
				c="bright"
				loading={isSyncing}
				// Mantine tints the button behind its loader; the spinner alone shows the sync.
				styles={{ loader: { backgroundColor: "transparent" } }}
				size="lg"
				onClick={() => run("sync")}
				aria-label="Sync">
				{commandIcon("sync")}
			</ActionIcon>
		</AppTooltip>
	);
}

export default SyncButton;
