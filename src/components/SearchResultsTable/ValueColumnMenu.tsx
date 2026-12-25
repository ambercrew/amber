import { Group, Menu, ScrollArea, Text, UnstyledButton } from "@mantine/core";
import { SearchSortDto } from "../../api/search/dto/searchSortDto";
import {
	DropdownIcon,
	SortedAscendingIcon,
	SortedDescendingIcon,
} from "../../config/icons";
import { THIN_SCROLLBAR_SIZE } from "../../theme";
import { SearchResultColumn, searchResultColumns } from "./searchResultColumns";

/** So it scrolls rather than leaving a phone held sideways. */
const MENU_MAX_HEIGHT = "85dvh";

interface ValueColumnMenuProps {
	/** The column shown. */
	column: SearchResultColumn;
	onColumnChange: (column: SearchResultColumn) => void;
	sort: SearchSortDto;
	onSortChange: (sort: SearchSortDto) => void;
}

/** A narrow table's second header: picks the column it shows and sorts by it. */
export default function ValueColumnMenu({
	column,
	onColumnChange,
	sort,
	onSortChange,
}: ValueColumnMenuProps) {
	const label = searchResultColumns.find(({ id }) => id === column)?.label;
	const sortLabel =
		searchResultColumns.find(({ id }) => id === sort.column)?.label ??
		"Name";
	const SortedIcon =
		sort.direction === "asc" ? SortedAscendingIcon : SortedDescendingIcon;

	function pick(picked: SearchResultColumn) {
		onColumnChange(picked);
		// Tags have no order, so they leave the sort as it is.
		if (picked !== "tags" && picked !== sort.column)
			onSortChange({ column: picked, direction: "asc" });
	}

	return (
		<Menu position="bottom-end" shadow="md" withinPortal>
			<Menu.Target>
				<UnstyledButton
					w="100%"
					h="100%"
					fw="inherit"
					fz="inherit"
					c="inherit">
					<Group gap={2} wrap="nowrap">
						<Text inherit lh={1.2} lineClamp={2}>
							{label}
						</Text>
						{sort.column === column && (
							<SortedIcon
								size={12}
								style={{ flex: "none" }}
								aria-hidden="true"
							/>
						)}
						<DropdownIcon
							size={12}
							style={{ flex: "none" }}
							aria-hidden="true"
						/>
					</Group>
				</UnstyledButton>
			</Menu.Target>
			<Menu.Dropdown>
				<ScrollArea.Autosize
					mah={MENU_MAX_HEIGHT}
					type="auto"
					scrollbarSize={THIN_SCROLLBAR_SIZE}>
					<Menu.Label>Show and sort by</Menu.Label>
					<Menu.RadioGroup value={column}>
						{searchResultColumns.map(({ id, label }) => (
							<Menu.RadioItem
								key={id}
								value={id}
								closeMenuOnClick
								// Not the group's `onChange`, which skips the column shown, though it may not be sorted by.
								onClick={() => pick(id)}>
								{label}
							</Menu.RadioItem>
						))}
					</Menu.RadioGroup>
					<Menu.Divider />
					<Menu.Label>Sorted by {sortLabel}</Menu.Label>
					<Menu.RadioGroup
						value={sort.direction}
						onChange={direction =>
							onSortChange({
								...sort,
								direction:
									direction as SearchSortDto["direction"],
							})
						}>
						<Menu.RadioItem
							value="asc"
							closeMenuOnClick
							rightSection={<SortedAscendingIcon size={14} />}>
							Ascending
						</Menu.RadioItem>
						<Menu.RadioItem
							value="desc"
							closeMenuOnClick
							rightSection={<SortedDescendingIcon size={14} />}>
							Descending
						</Menu.RadioItem>
					</Menu.RadioGroup>
				</ScrollArea.Autosize>
			</Menu.Dropdown>
		</Menu>
	);
}
