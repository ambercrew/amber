import { ActionIcon, Menu, Text } from "@mantine/core";
import { modals } from "@mantine/modals";
import {
	CopyIcon,
	DotsThreeVerticalIcon,
	PencilSimpleIcon,
	StarIcon,
	TrashIcon,
} from "@phosphor-icons/react";
import {
	cloneStudyProfile,
	deleteStudyProfile,
	setDefaultStudyProfile,
} from "../../../api/study/api/studyProfileApi";
import { StudyProfileDto } from "../../../api/study/dto/studyProfileDto";
import AppTooltip from "../../../components/AppTooltip/AppTooltip";

interface ProfileActionsMenuProps {
	/** `null` while a new profile is being created, which has nothing to act on yet. */
	profile: StudyProfileDto | null;
	onRename: () => void;
	/** After a change to the profile list, with the profile to select if it should change. */
	onChanged: (selectId?: string) => void;
}

/** The actions on a saved profile, which apply at once, apart from the form's edits. */
function ProfileActionsMenu({
	profile,
	onRename,
	onChanged,
}: ProfileActionsMenuProps) {
	async function handleClone() {
		if (!profile) return;
		const cloned = await cloneStudyProfile(profile.id);
		onChanged(cloned.id);
	}

	async function handleSetDefault() {
		if (!profile) return;
		await setDefaultStudyProfile(profile.id);
		onChanged();
	}

	function handleDelete() {
		if (!profile) return;
		modals.openConfirmModal({
			title: "Delete profile",
			children: (
				<Text>
					Are you sure you want to delete &quot;{profile.name}
					&quot;? This cannot be undone.
				</Text>
			),
			labels: { confirm: "Delete", cancel: "Cancel" },
			confirmProps: { color: "red" },
			centered: true,
			onConfirm: () => {
				void deleteStudyProfile(profile.id).then(() => onChanged());
			},
		});
	}

	return (
		<Menu position="bottom-end" width={180} disabled={!profile}>
			<Menu.Target>
				<AppTooltip label="Profile actions">
					<ActionIcon
						variant="default"
						size="input-sm"
						aria-label="Profile actions"
						disabled={!profile}>
						<DotsThreeVerticalIcon />
					</ActionIcon>
				</AppTooltip>
			</Menu.Target>
			<Menu.Dropdown>
				<Menu.Item
					leftSection={<PencilSimpleIcon size={16} />}
					onClick={onRename}>
					Rename
				</Menu.Item>
				<Menu.Item
					leftSection={<CopyIcon size={16} />}
					onClick={() => void handleClone()}>
					Clone
				</Menu.Item>
				{profile && !profile.isDefault && (
					<>
						<Menu.Item
							leftSection={<StarIcon size={16} />}
							onClick={() => void handleSetDefault()}>
							Make default
						</Menu.Item>
						<Menu.Divider />
						<Menu.Item
							color="red"
							leftSection={<TrashIcon size={16} />}
							onClick={handleDelete}>
							Delete
						</Menu.Item>
					</>
				)}
			</Menu.Dropdown>
		</Menu>
	);
}

export default ProfileActionsMenu;
