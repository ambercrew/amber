import { useEffect, useState } from "react";
import { Combobox, Group, Select, Stack, Text } from "@mantine/core";
import AppModal from "../../../components/AppModal/AppModal";
import { useIsSmallScreen } from "../../../hooks/useIsSmallScreen";
import {
	createStudyProfile,
	getEffectiveStudyProfile,
	listStudyProfiles,
	renameStudyProfile,
} from "../../../api/study/api/studyProfileApi";
import { StudyProfileDto } from "../../../api/study/dto/studyProfileDto";
import useAppDispatch from "../../../hooks/useAppDispatch";
import useAppSelector from "../../../hooks/useAppSelector";
import { closeStudyProfileModal } from "../../../stores/app/appReducer";
import { selectIsStudyProfileModalOpened } from "../../../stores/app/appSelectors";
import { selectCurrentElement } from "../../../stores/elements/elementsSelectors";
import DefaultProfileBadge from "./DefaultProfileBadge";
import ProfileActionsMenu from "./ProfileActionsMenu";
import { initialValues, toRequestDto } from "./ProfileForm/profileFormValues";
import ProfileForm from "./ProfileForm/ProfileForm";
import ProfileNameModal from "./ProfileNameModal";
import StudyProfileOption from "./StudyProfileOption";

const CREATE_PROFILE_VALUE = "__create__";

/** Fixed so switching tabs doesn't resize the dialog; capped to fit short windows under the header. */
const DESKTOP_BODY_HEIGHT =
	"calc(min(720px, 100dvh - var(--modal-y-offset) * 2 - 6rem))";

function StudyProfileModal() {
	const opened = useAppSelector(selectIsStudyProfileModalOpened);
	const currentElement = useAppSelector(selectCurrentElement);
	const dispatch = useAppDispatch();
	const isSmallScreen = useIsSmallScreen();
	const [profiles, setProfiles] = useState<StudyProfileDto[]>([]);
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const [nameDialog, setNameDialog] = useState<"rename" | "create" | null>(
		null,
	);

	function refresh(
		pickInitialId?: (list: StudyProfileDto[]) => string | null,
	) {
		void listStudyProfiles().then(list => {
			setProfiles(list);
			setSelectedId(prev => {
				const initialId = pickInitialId?.(list);
				if (initialId && list.some(profile => profile.id === initialId))
					return initialId;
				if (prev && list.some(profile => profile.id === prev))
					return prev;
				return list[0]?.id ?? null;
			});
		});
	}

	useEffect(() => {
		if (!opened) return;

		if (currentElement) {
			void getEffectiveStudyProfile(currentElement.data.meta.elementId)
				.then(effective => refresh(() => effective.profile.id))
				.catch(() =>
					refresh(
						list =>
							list.find(profile => profile.isDefault)?.id ?? null,
					),
				);
		} else {
			refresh(
				list => list.find(profile => profile.isDefault)?.id ?? null,
			);
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [opened]);

	const selected =
		profiles.find(profile => profile.id === selectedId) ?? null;

	function handleProfileChange(value: string | null) {
		// Creating asks for the name first, keeping the current profile selected until it exists.
		if (value === CREATE_PROFILE_VALUE) setNameDialog("create");
		else setSelectedId(value);
	}

	async function handleRename(name: string) {
		if (!selected) return;
		await renameStudyProfile(selected.id, name);
		refresh();
	}

	// Saved at once with the default settings, so it's an ordinary profile to edit, rename or make default.
	async function handleCreate(name: string) {
		const created = await createStudyProfile(
			toRequestDto(initialValues(null), name),
		);
		refresh(() => created.id);
	}

	return (
		<AppModal
			opened={opened}
			onClose={() => dispatch(closeStudyProfileModal())}
			fullScreenOnSmallScreen
			title="Study profiles"
			size="xl">
			<Stack
				gap="md"
				flex={1}
				mih={0}
				h={isSmallScreen ? undefined : DESKTOP_BODY_HEIGHT}>
				<Group gap="xs" align="flex-end" wrap="nowrap">
					<Select
						flex={1}
						data-autofocus
						label="Profile"
						value={selectedId}
						allowDeselect={false}
						data={[
							...profiles.map(profile => ({
								value: profile.id,
								label: profile.name,
							})),
							{
								value: CREATE_PROFILE_VALUE,
								label: "Create new profile…",
							},
						]}
						renderOption={({ option, checked }) => {
							const profile = profiles.find(
								p => p.id === option.value,
							);
							return (
								<StudyProfileOption
									label={option.label}
									isDefault={profile?.isDefault ?? false}
									checked={checked ?? false}
								/>
							);
						}}
						// The badge sits before the chevron, as in the options; clicks pass through to open the list.
						rightSection={
							selected?.isDefault ? (
								<Group gap={6} wrap="nowrap">
									<DefaultProfileBadge />
									<Combobox.Chevron />
								</Group>
							) : undefined
						}
						rightSectionWidth={selected?.isDefault ? 84 : undefined}
						rightSectionPointerEvents="none"
						nothingFoundMessage="Nothing found..."
						onChange={handleProfileChange}
					/>
					<ProfileActionsMenu
						profile={selected}
						onRename={() => setNameDialog("rename")}
						onChanged={selectId => refresh(() => selectId ?? null)}
					/>
				</Group>

				{selected ? (
					<ProfileForm
						key={selected.id}
						profile={selected}
						onSaved={() => refresh()}
						onSubmitted={() => dispatch(closeStudyProfileModal())}
					/>
				) : (
					<Text size="sm" c="dimmed">
						No profiles yet. Choose &quot;Create new profile…&quot;
						above to make one.
					</Text>
				)}
			</Stack>
			{nameDialog === "rename" && selected && (
				<ProfileNameModal
					title="Rename profile"
					confirmLabel="Rename"
					initialName={selected.name}
					onClose={() => setNameDialog(null)}
					onConfirm={handleRename}
				/>
			)}
			{nameDialog === "create" && (
				<ProfileNameModal
					title="Name the new profile"
					confirmLabel="Create"
					initialName="New profile"
					onClose={() => setNameDialog(null)}
					onConfirm={handleCreate}
				/>
			)}
		</AppModal>
	);
}

export default StudyProfileModal;
