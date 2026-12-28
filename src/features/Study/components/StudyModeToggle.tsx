import { ActionIcon } from "@mantine/core";
import { ExitStudySessionIcon, StudyModeIcon } from "../../../config/icons";
import { useRunCommand } from "../../../commands/useRunCommand";
import useAppSelector from "../../../hooks/useAppSelector";
import { selectStudyStatus } from "../../../stores/study/studySelectors";
import AppTooltip from "../../../components/AppTooltip/AppTooltip";
import { TOGGLE_STUDY_SESSION_SHORTCUT } from "../../../config/shortcuts";
import { headerSizes } from "../../../utils/headerSizes";

/** Starts or ends a study session, tinted amber while one is running. */
function StudyModeToggle() {
	const run = useRunCommand();
	const studying = useAppSelector(selectStudyStatus) === "studying";
	const sizes = headerSizes();
	const Icon = studying ? ExitStudySessionIcon : StudyModeIcon;

	return (
		<AppTooltip
			label={studying ? "End study session" : "Start study session"}
			shortcut={TOGGLE_STUDY_SESSION_SHORTCUT}>
			<ActionIcon
				variant={studying ? "light" : "subtle"}
				color={studying ? undefined : "gray"}
				c={studying ? undefined : "dimmed"}
				size={sizes.button}
				aria-label="Study session"
				aria-pressed={studying}
				// A click leaves no focus behind, or the space meant to show the answer would end the session.
				onFocus={({ target }) => {
					if (!target.matches(":focus-visible")) target.blur();
				}}
				onClick={() =>
					run(studying ? "enter-edit-mode" : "enter-study-mode")
				}>
				{/* Solid, as an outlined stop looks like the window's maximize button. */}
				<Icon
					size={sizes.icon}
					weight={studying ? "fill" : undefined}
				/>
			</ActionIcon>
		</AppTooltip>
	);
}

export default StudyModeToggle;
