import { Menu } from "@mantine/core";
import { ElementScopeDto } from "../../../api/savedQueries/dto/elementScopeDto";
import { useRunCommand } from "../../../commands/useRunCommand";
import { useRecentCustomQueries } from "../../../components/QueryPicker/useRecentCustomQueries";
import { StudyScopeIcon } from "../../../config/icons";
import useAppDispatch from "../../../hooks/useAppDispatch";
import useAppSelector from "../../../hooks/useAppSelector";
import { changeStudyScopeAction } from "../../../stores/study/studyScopeActions";
import { selectStudyStatus } from "../../../stores/study/studySelectors";

interface StudyResultsMenuItemProps {
	/** What the results come from; `null` for everything. */
	scope: ElementScopeDto | null;
	hasResults: boolean;
}

/** Scopes studying to the Browser's query, whatever is selected, and starts a session. */
export default function StudyResultsMenuItem({
	scope,
	hasResults,
}: StudyResultsMenuItemProps) {
	const dispatch = useAppDispatch();
	const runCommand = useRunCommand();
	const { remember } = useRecentCustomQueries();
	const isStudying = useAppSelector(selectStudyStatus) === "studying";

	function handleClick() {
		dispatch(changeStudyScopeAction(scope));
		if (scope?.type === "custom") remember(scope.filters);
		runCommand("enter-study-mode");
	}

	return (
		<Menu.Item
			leftSection={<StudyScopeIcon size={16} />}
			// Like the scope setting, locked while a session runs.
			disabled={isStudying || !hasResults}
			onClick={handleClick}>
			Study these results
		</Menu.Item>
	);
}
