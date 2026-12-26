import { ActionIcon, Indicator, Menu, VisuallyHidden } from "@mantine/core";
import { StudyProfileDto } from "../../../../api/study/dto/studyProfileDto";
import { BibliographicalSourceResponseDto } from "../../../../api/bibliographicalSources/dto/bibliographicalSourceDto";
import { SearchElementResultDto } from "../../../../api/search/dto/searchElementResultDto";
import { BulkActionsIcon } from "../../../../config/icons";
import AppTooltip from "../../../../components/AppTooltip/AppTooltip";
import { resultCountLabel } from "../../../../utils/resultCountLabel";
import BulkActionMenuItems from "./BulkActionMenuItems";
import { useBulkActions } from "./useBulkActions";

/** A longer number would reach the next button; the tooltip has it exactly. */
const BADGE_MAX = 99;
/** Short enough to stay clear of the icon below it. */
const BADGE_SIZE = "0.875rem";

/** Rather than `disabled`, so the tooltip still shows its reason; outlined as the theme does those. */
const DISABLED_PROPS = {
	"data-disabled": true,
	"aria-disabled": true,
	style: {
		borderColor: "var(--mantine-color-default-border)",
		background: "transparent",
	},
};

interface BulkActionsBarProps {
	selectedResults: SearchElementResultDto[];
	resultCount: number;
	profiles: StudyProfileDto[];
	sources: BibliographicalSourceResponseDto[];
	onClearSelection: () => void;
	onActionComplete: () => void;
}

/** What can be done with the selected rows, with how many there are as a badge; greyed out without any. */
export default function BulkActionsBar({
	selectedResults,
	resultCount,
	profiles,
	sources,
	onClearSelection,
	onActionComplete,
}: BulkActionsBarProps) {
	const { modals, menuItemProps } = useBulkActions({
		elements: selectedResults,
		profiles,
		sources,
		onDeleted: onClearSelection,
		onActionComplete,
	});
	const hasSelection = selectedResults.length > 0;
	const label = hasSelection
		? `Actions (${selectedResults.length.toLocaleString()})`
		: "Actions";

	const disabledProps = hasSelection ? {} : DISABLED_PROPS;

	return (
		<>
			<VisuallyHidden role="status">
				{hasSelection &&
					resultCountLabel(resultCount, selectedResults.length)}
			</VisuallyHidden>
			<Indicator
				disabled={!hasSelection}
				label={selectedResults.length}
				maxValue={BADGE_MAX}
				// At the corner, a long number would reach the next button.
				position="top-center"
				size={BADGE_SIZE}>
				<Menu
					position="bottom-end"
					shadow="md"
					withinPortal
					disabled={!hasSelection}>
					<Menu.Target>
						<AppTooltip
							label={
								hasSelection
									? label
									: "Select one or more rows first"
							}
							touch>
							<ActionIcon
								variant="default"
								size="input-xs"
								aria-label={label}
								{...disabledProps}>
								<BulkActionsIcon size={16} />
							</ActionIcon>
						</AppTooltip>
					</Menu.Target>
					<Menu.Dropdown>
						<BulkActionMenuItems {...menuItemProps} />
					</Menu.Dropdown>
				</Menu>
			</Indicator>

			{modals}
		</>
	);
}
