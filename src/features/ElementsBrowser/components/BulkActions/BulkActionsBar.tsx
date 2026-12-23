import { Button, Group, Menu } from "@mantine/core";
import { StudyProfileDto } from "../../../../api/study/dto/studyProfileDto";
import { BibliographicalSourceResponseDto } from "../../../../api/bibliographicalSources/dto/bibliographicalSourceDto";
import { SearchElementResultDto } from "../../../../api/search/dto/searchElementResultDto";
import { BulkActionsIcon, DropdownIcon } from "../../../../config/icons";
import { resultCountLabel } from "../../../../utils/resultCountLabel";
import ResultCount from "../../../../components/SearchResultsTable/ResultCount";
import BulkActionMenuItems from "./BulkActionMenuItems";
import { useBulkActions } from "./useBulkActions";

function selectionLabel(selectedCount: number, resultCount: number): string {
	if (selectedCount === 0) {
		return resultCountLabel(resultCount);
	}
	if (selectedCount === resultCount && resultCount > 1) {
		return `All ${resultCount} selected`;
	}
	return `${selectedCount} of ${resultCount} selected`;
}

interface BulkActionsBarProps {
	selectedResults: SearchElementResultDto[];
	resultCount: number;
	searching: boolean;
	profiles: StudyProfileDto[];
	sources: BibliographicalSourceResponseDto[];
	onClearSelection: () => void;
	onActionComplete: () => void;
}

export default function BulkActionsBar({
	selectedResults,
	resultCount,
	searching,
	profiles,
	sources,
	onClearSelection,
	onActionComplete,
}: BulkActionsBarProps) {
	const { modals, menuItemProps } = useBulkActions({
		elements: selectedResults,
		profiles,
		sources,
		onDone: onClearSelection,
		onActionComplete,
	});
	const hasSelection = selectedResults.length > 0;

	return (
		<>
			<Group gap="xs" wrap="nowrap" align="center">
				<ResultCount
					label={selectionLabel(selectedResults.length, resultCount)}
					searching={searching}
				/>
				<Menu
					position="bottom-start"
					shadow="md"
					withinPortal
					disabled={!hasSelection}>
					<Menu.Target>
						<Button
							variant="default"
							disabled={!hasSelection}
							size="xs"
							leftSection={<BulkActionsIcon size={14} />}
							rightSection={<DropdownIcon size={14} />}>
							Actions
						</Button>
					</Menu.Target>
					<Menu.Dropdown>
						<BulkActionMenuItems {...menuItemProps} />
					</Menu.Dropdown>
				</Menu>
			</Group>

			{modals}
		</>
	);
}
