import { Menu } from "@mantine/core";
import {
	ElementStatus,
	elementStatusOptions,
} from "../../../../types/study/elementStatus";
import {
	AddIcon,
	BibliographicalSourcePropertyIcon,
	DeleteIcon,
	ELEMENT_STATUS_ICONS,
	MoveToFolderIcon,
	RemoveIcon,
	RescheduleIcon,
	ResetIcon,
	SetPriorityIcon,
	SetDueDateIcon,
	SpreadDueDatesIcon,
	StatusPropertyIcon,
	StudyProfilePropertyIcon,
	TagsPropertyIcon,
} from "../../../../config/icons";
import { BulkActionModal } from "./useBulkActions";

interface BulkActionMenuItemsProps {
	onOpenModal: (modal: BulkActionModal) => void;
	onSetStatus: (status: ElementStatus, label: string) => void;
}

/** What can be done to elements, in the Actions menu and a row's right-click menu alike. */
export default function BulkActionMenuItems({
	onOpenModal,
	onSetStatus,
}: BulkActionMenuItemsProps) {
	return (
		<>
			<Menu.Sub position="right-start" shadow="md">
				<Menu.Sub.Target>
					<Menu.Sub.Item leftSection={<RescheduleIcon size={16} />}>
						Reschedule
					</Menu.Sub.Item>
				</Menu.Sub.Target>
				<Menu.Sub.Dropdown>
					<Menu.Item
						leftSection={<SetDueDateIcon size={16} />}
						onClick={() => onOpenModal("due")}>
						Set due date
					</Menu.Item>
					<Menu.Item
						leftSection={<SpreadDueDatesIcon size={16} />}
						onClick={() => onOpenModal("spreadDue")}>
						Spread due dates
					</Menu.Item>
					<Menu.Item
						leftSection={<StudyProfilePropertyIcon size={16} />}
						onClick={() => onOpenModal("profile")}>
						Set study profile
					</Menu.Item>
					<Menu.Item
						leftSection={<ResetIcon size={16} />}
						onClick={() => onOpenModal("reset")}>
						Reset card repetitions
					</Menu.Item>
				</Menu.Sub.Dropdown>
			</Menu.Sub>
			<Menu.Sub position="right-start" shadow="md">
				<Menu.Sub.Target>
					<Menu.Sub.Item
						leftSection={<StatusPropertyIcon size={16} />}>
						Set status
					</Menu.Sub.Item>
				</Menu.Sub.Target>
				<Menu.Sub.Dropdown>
					{elementStatusOptions.map(option => {
						const StatusIcon = ELEMENT_STATUS_ICONS[option.value];
						return (
							<Menu.Item
								key={option.value}
								leftSection={<StatusIcon size={16} />}
								onClick={() =>
									onSetStatus(option.value, option.label)
								}>
								{option.label}
							</Menu.Item>
						);
					})}
				</Menu.Sub.Dropdown>
			</Menu.Sub>
			<Menu.Sub position="right-start" shadow="md">
				<Menu.Sub.Target>
					<Menu.Sub.Item leftSection={<TagsPropertyIcon size={16} />}>
						Tags
					</Menu.Sub.Item>
				</Menu.Sub.Target>
				<Menu.Sub.Dropdown>
					<Menu.Item
						leftSection={<AddIcon size={16} />}
						onClick={() => onOpenModal("addTag")}>
						Add tag
					</Menu.Item>
					<Menu.Item
						leftSection={<RemoveIcon size={16} />}
						onClick={() => onOpenModal("removeTag")}>
						Remove tag
					</Menu.Item>
				</Menu.Sub.Dropdown>
			</Menu.Sub>
			<Menu.Divider />
			<Menu.Item
				leftSection={<SetPriorityIcon size={16} />}
				onClick={() => onOpenModal("priority")}>
				Set priority
			</Menu.Item>
			<Menu.Item
				leftSection={<BibliographicalSourcePropertyIcon size={16} />}
				onClick={() => onOpenModal("source")}>
				Set source
			</Menu.Item>
			<Menu.Item
				leftSection={<MoveToFolderIcon size={16} />}
				onClick={() => onOpenModal("move")}>
				Move to folder
			</Menu.Item>
			<Menu.Item
				color="red"
				leftSection={<DeleteIcon size={16} />}
				onClick={() => onOpenModal("delete")}>
				Delete elements
			</Menu.Item>
		</>
	);
}
