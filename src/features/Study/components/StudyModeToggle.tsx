import { Center, SegmentedControl, VisuallyHidden } from "@mantine/core";
import type { Icon } from "@phosphor-icons/react";
import { EditModeIcon, StudyModeIcon } from "../../../config/icons";
import { useRunCommand } from "../../../commands/useRunCommand";
import useAppSelector from "../../../hooks/useAppSelector";
import { selectStudyStatus } from "../../../stores/study/studySelectors";
import AppTooltip from "../../../components/AppTooltip/AppTooltip";
import { TOGGLE_STUDY_SESSION_SHORTCUT } from "../../../config/shortcuts";
import { headerSizes } from "../../../utils/headerSizes";

// Shows the modes, not the action, so it keeps its own icons rather than the commands'.
function StudyModeToggle() {
	const run = useRunCommand();
	const status = useAppSelector(selectStudyStatus);
	const sizes = headerSizes();

	const studying = status === "studying";

	const mode = (value: string, name: string, ModeIcon: Icon) => ({
		value,
		label: (
			<Center>
				<ModeIcon size={sizes.icon} />
				<VisuallyHidden>{name}</VisuallyHidden>
			</Center>
		),
	});

	return (
		<AppTooltip
			label={studying ? "End study session" : "Start study session"}
			shortcut={TOGGLE_STUDY_SESSION_SHORTCUT}>
			<SegmentedControl
				size={sizes.toggle}
				aria-label="Mode"
				// A click leaves no focus behind, or the arrow keys meant to scroll the page would switch the mode.
				onFocus={({ target }) => {
					if (!target.matches(":focus-visible")) target.blur();
				}}
				color={
					studying ? "var(--mantine-primary-color-filled)" : undefined
				}
				data={[
					mode("editing", "Edit", EditModeIcon),
					mode("studying", "Study", StudyModeIcon),
				]}
				value={studying ? "studying" : "editing"}
				onChange={value =>
					run(
						value === "studying"
							? "enter-study-mode"
							: "enter-edit-mode",
					)
				}
			/>
		</AppTooltip>
	);
}

export default StudyModeToggle;
