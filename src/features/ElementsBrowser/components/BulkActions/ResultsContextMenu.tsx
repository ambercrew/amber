import { Box, Menu, Text } from "@mantine/core";
import { ReactNode, SyntheticEvent, useState } from "react";
import { Link } from "react-router";
import { StudyProfileDto } from "../../../../api/study/dto/studyProfileDto";
import { BibliographicalSourceResponseDto } from "../../../../api/bibliographicalSources/dto/bibliographicalSourceDto";
import { SearchElementResultDto } from "../../../../api/search/dto/searchElementResultDto";
import { OpenIcon } from "../../../../config/icons";
import { useIsCoarsePointer } from "../../../../hooks/useIsCoarsePointer";
import { paths } from "../../../../paths";
import { elementKey } from "../../../../utils/elementKey";
import BulkActionMenuItems from "./BulkActionMenuItems";
import { useBulkActions } from "./useBulkActions";

const NAME_MAX_WIDTH = "14rem";

interface ResultsContextMenuProps {
	results: SearchElementResultDto[];
	selectedResults: SearchElementResultDto[];
	profiles: StudyProfileDto[];
	sources: BibliographicalSourceResponseDto[];
	onClearSelection: () => void;
	onActionComplete: () => void;
	/** The results table, whose rows carry their `data-index`. */
	children: ReactNode;
}

/** A row's right-click menu: acts on the whole selection when the row is part of it, else on that row alone. */
export default function ResultsContextMenu({
	results,
	selectedResults,
	profiles,
	sources,
	onClearSelection,
	onActionComplete,
	children,
}: ResultsContextMenuProps) {
	const coarsePointer = useIsCoarsePointer();
	// Kept after the menu closes, for the modal it opened.
	const [target, setTarget] = useState<{
		elements: SearchElementResultDto[];
		isSelection: boolean;
	}>({ elements: [], isSelection: false });
	const { modals, menuItemProps } = useBulkActions({
		elements: target.elements,
		profiles,
		sources,
		onDeleted: () => {
			if (target.isSelection) onClearSelection();
		},
		onActionComplete,
	});
	const only = target.elements.length === 1 ? target.elements[0] : null;

	function pickTarget(event: SyntheticEvent) {
		const row = (event.target as Element).closest<HTMLElement>(
			"tr[data-index]",
		);
		const result = row && results[Number(row.dataset.index)];
		if (!result) {
			// Keeps the menu from opening on the header or below the rows.
			event.stopPropagation();
			return;
		}
		const isSelection = selectedResults.some(
			selected => elementKey(selected) === elementKey(result),
		);
		setTarget({
			elements: isSelection ? selectedResults : [result],
			isSelection,
		});
	}

	return (
		<>
			<Menu shadow="md" withinPortal>
				<Menu.ContextMenu disabled={coarsePointer}>
					<Box
						mih={0}
						display="flex"
						style={{ flexDirection: "column" }}
						onContextMenuCapture={pickTarget}
						// Mantine's long press, on a laptop's touch screen, sends no `contextmenu`.
						onTouchStartCapture={
							coarsePointer ? undefined : pickTarget
						}>
						{/* The menu's target can't be selected as text, but the rows' is there to copy. */}
						<Box
							mih={0}
							display="flex"
							style={{
								flexDirection: "column",
								userSelect: "text",
							}}>
							{children}
						</Box>
					</Box>
				</Menu.ContextMenu>
				<Menu.Dropdown>
					<Menu.Label>
						<Text inherit truncate maw={NAME_MAX_WIDTH}>
							{only
								? only.name
								: `${target.elements.length} selected elements`}
						</Text>
					</Menu.Label>
					{only && (
						<Menu.Item
							component={Link}
							to={paths.element(only.type, only.id)}
							leftSection={<OpenIcon size={16} />}>
							Open
						</Menu.Item>
					)}
					<BulkActionMenuItems {...menuItemProps} />
				</Menu.Dropdown>
			</Menu>
			{modals}
		</>
	);
}
