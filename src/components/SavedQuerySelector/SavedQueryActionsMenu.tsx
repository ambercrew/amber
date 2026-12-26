import { ReactNode } from "react";
import { ActionIcon, Indicator, Menu } from "@mantine/core";
import {
	AddIcon,
	DeleteIcon,
	DuplicateIcon,
	EditIcon,
	MoreActionsIcon,
	SaveIcon,
	UndoIcon,
} from "../../config/icons";
import AppTooltip from "../AppTooltip/AppTooltip";

interface SavedQueryActionsMenuProps {
	/** Items shown first, apart from the ones about saving. */
	queryActions?: ReactNode;
	/** Whether a saved query is loaded, to act on. */
	loaded: boolean;
	/** Whether the loaded one has unsaved changes, which a dot marks. */
	edited: boolean;
	/** Whether an item opened a modal, which the focus then stays with. */
	modalOpened: boolean;
	onSave: () => void;
	onSaveAsNew: () => void;
	onRevert: () => void;
	onRename: () => void;
	onDuplicate: () => void;
	onDelete: () => void;
}

/** What can be done with the current query: saving it, and managing the saved one it was loaded from. */
export default function SavedQueryActionsMenu({
	queryActions,
	loaded,
	edited,
	modalOpened,
	onSave,
	onSaveAsNew,
	onRevert,
	onRename,
	onDuplicate,
	onDelete,
}: SavedQueryActionsMenuProps) {
	const label = edited
		? "Saved query actions (unsaved changes)"
		: "Saved query actions";

	return (
		<Indicator disabled={!edited} size={8} offset={3}>
			<Menu
				position="bottom-start"
				shadow="md"
				withinPortal
				returnFocus={!modalOpened}>
				<Menu.Target>
					<AppTooltip label={label} touch>
						<ActionIcon
							variant="default"
							size="input-xs"
							aria-label={label}>
							<MoreActionsIcon size={16} />
						</ActionIcon>
					</AppTooltip>
				</Menu.Target>
				<Menu.Dropdown>
					{queryActions && (
						<>
							{queryActions}
							<Menu.Divider />
						</>
					)}
					{edited && (
						<>
							<Menu.Item
								leftSection={<SaveIcon size={16} />}
								onClick={onSave}>
								Save changes
							</Menu.Item>
							<Menu.Item
								leftSection={<UndoIcon size={16} />}
								onClick={onRevert}>
								Revert changes
							</Menu.Item>
						</>
					)}
					<Menu.Item
						leftSection={
							loaded ? (
								<AddIcon size={16} />
							) : (
								<SaveIcon size={16} />
							)
						}
						onClick={onSaveAsNew}>
						{loaded ? "Save as new query" : "Save current query"}
					</Menu.Item>
					{loaded && (
						<>
							<Menu.Divider />
							<Menu.Item
								leftSection={<EditIcon size={16} />}
								onClick={onRename}>
								Rename
							</Menu.Item>
							{/* It copies the saved version and loads it, which would lose the changes. */}
							{!edited && (
								<Menu.Item
									leftSection={<DuplicateIcon size={16} />}
									onClick={onDuplicate}>
									Duplicate
								</Menu.Item>
							)}
							<Menu.Item
								color="red"
								leftSection={<DeleteIcon size={16} />}
								onClick={onDelete}>
								Delete
							</Menu.Item>
						</>
					)}
				</Menu.Dropdown>
			</Menu>
		</Indicator>
	);
}
