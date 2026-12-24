import {
	Checkbox,
	Group,
	rem,
	Table,
	TableThProps,
	Text,
	UnstyledButton,
} from "@mantine/core";
import { ReactNode, Ref, useRef } from "react";
import {
	SortAscendingIcon,
	SortDescendingIcon,
	SortableIcon,
} from "../../config/icons";
import { SearchElementResultDto } from "../../api/search/dto/searchElementResultDto";
import { ElementId } from "../../types/elements/elementId";
import { elementKey } from "../../utils/elementKey";
import { nextSearchSort } from "../../utils/searchSort";
import {
	SearchSortColumn,
	SearchSortDto,
} from "../../api/search/dto/searchSortDto";
import { VirtualItem } from "@tanstack/react-virtual";
import SearchResultRows from "./SearchResultRows";
import { SearchResultColumn, searchResultColumns } from "./searchResultColumns";

// Name takes what the other columns leave, but at least this.
const NAME_COLUMN_MIN_WIDTH = 240;
const CHECKBOX_COLUMN_WIDTH = 40;
/** In px. No wider than a cell's padding, which is all the vertical scrollbar then covers. */
const SCROLLBAR_SIZE = 10;
/** Fixed, as the vertical scrollbar starts below it and a row focused with the keyboard stays clear of it. */
const HEADER_HEIGHT = rem(42);

interface SortableThProps extends TableThProps {
	column: SearchSortColumn;
	sort: SearchSortDto;
	onSortChange: (sort: SearchSortDto) => void;
	numeric?: boolean;
	children: ReactNode;
}

function SortableTh({
	column,
	sort,
	onSortChange,
	numeric,
	children,
	...props
}: SortableThProps) {
	const sorted = sort.column === column;
	const Icon = !sorted
		? SortableIcon
		: sort.direction === "asc"
			? SortAscendingIcon
			: SortDescendingIcon;

	return (
		<Table.Th
			fw={500}
			{...props}
			aria-sort={
				sorted
					? sort.direction === "asc"
						? "ascending"
						: "descending"
					: undefined
			}>
			<UnstyledButton
				fw="inherit"
				fz="inherit"
				c="inherit"
				display="block"
				ml={numeric ? "auto" : undefined}
				onClick={() => onSortChange(nextSearchSort(sort, column))}>
				<Group gap={4} wrap="nowrap">
					{children}
					<Icon
						size={14}
						opacity={sorted ? 1 : 0.4}
						aria-hidden="true"
					/>
				</Group>
			</UnstyledButton>
		</Table.Th>
	);
}

interface SearchResultsTableProps {
	/** Already sorted by `sort`, which the backend applies. */
	results: SearchElementResultDto[];
	sort: SearchSortDto;
	onSortChange: (sort: SearchSortDto) => void;
	/** The columns shown beside Name, in any order. */
	columns: SearchResultColumn[];
	/** Names for the study profile and source columns, by id. */
	profileNames?: Map<string, string>;
	sourceTitles?: Map<string, string>;
	/** For coming back to the same scroll position: see `SearchResultRows`. */
	initialMeasurements?: VirtualItem[];
	onRowsUnmount?: (measurements: VirtualItem[]) => void;
	/**
	 * Taller than this, the table scrolls under its header. Without it, that's at the height its flex column
	 * has left.
	 */
	maxHeight?: string;
	/** What the table scrolls in. */
	viewportRef?: Ref<HTMLDivElement>;
	/** Adds a checkbox column; read-only without it. */
	selection?: {
		selectedIds: ElementId[];
		onSelectionChange: (ids: ElementId[]) => void;
	};
}

const NO_SELECTION: ElementId[] = [];

export default function SearchResultsTable({
	results,
	sort,
	onSortChange,
	columns,
	profileNames,
	sourceTitles,
	initialMeasurements,
	onRowsUnmount,
	maxHeight,
	viewportRef,
	selection,
}: SearchResultsTableProps) {
	const selectedIds = selection?.selectedIds ?? NO_SELECTION;
	// By key, as sorting or searching again moves the row.
	const lastClickedKeyRef = useRef<string | null>(null);

	if (results.length === 0) {
		return (
			<Text c="dimmed" size="sm" ta="center" py="md">
				No elements match the current filters.
			</Text>
		);
	}

	const shownColumns = searchResultColumns.filter(column =>
		columns.includes(column.id),
	);
	const shownColumnIds = shownColumns.map(column => column.id);
	const minWidth = shownColumns.reduce(
		(total, column) => total + column.width,
		NAME_COLUMN_MIN_WIDTH + (selection ? CHECKBOX_COLUMN_WIDTH : 0),
	);
	const selectedKeys = new Set(selectedIds.map(elementKey));
	const allSelected =
		results.length > 0 &&
		results.every(r => selectedKeys.has(elementKey(r)));
	const someSelected = results.some(r => selectedKeys.has(elementKey(r)));

	function toggleAll() {
		if (allSelected) {
			selection?.onSelectionChange([]);
		} else {
			selection?.onSelectionChange(
				results.map(r => ({ type: r.type, id: r.id })),
			);
		}
	}

	function toggleOne(
		result: SearchElementResultDto,
		index: number,
		shiftKey: boolean,
	) {
		const key = elementKey(result);
		const isSelected = selectedKeys.has(key);

		const lastClickedIndex = shiftKey
			? results.findIndex(
					r => elementKey(r) === lastClickedKeyRef.current,
				)
			: -1;

		if (lastClickedIndex !== -1) {
			const [start, end] = [lastClickedIndex, index].sort(
				(a, b) => a - b,
			);
			const rangeKeys = new Set(
				results.slice(start, end + 1).map(elementKey),
			);
			const merged = new Map(selectedIds.map(id => [elementKey(id), id]));
			if (isSelected) {
				rangeKeys.forEach(rangeKey => merged.delete(rangeKey));
			} else {
				results.slice(start, end + 1).forEach(r => {
					merged.set(elementKey(r), { type: r.type, id: r.id });
				});
			}
			selection?.onSelectionChange([...merged.values()]);
		} else if (isSelected) {
			selection?.onSelectionChange(
				selectedIds.filter(id => elementKey(id) !== key),
			);
		} else {
			selection?.onSelectionChange([
				...selectedIds,
				{ type: result.type, id: result.id },
			]);
		}

		lastClickedKeyRef.current = key;
	}

	return (
		<Table.ScrollContainer
			minWidth={minWidth}
			mih={0}
			// The viewport shrinks with it, so a few results get a short panel.
			display="flex"
			style={{
				overflow: "hidden",
				flexDirection: "column",
			}}
			scrollAreaProps={{
				// Shown whenever there's more to see, as that's how the other columns are found.
				type: "auto",
				scrollbarSize: SCROLLBAR_SIZE,
				viewportRef,
				viewportProps: {
					style: {
						height: "auto",
						minHeight: 0,
						maxHeight,
						scrollPaddingTop: HEADER_HEIGHT,
					},
				},
				styles: {
					// Lets the last row scroll clear of the horizontal scrollbar.
					content: { paddingBottom: rem(SCROLLBAR_SIZE) },
					// Only moves the vertical one, as the horizontal one is placed from the bottom.
					scrollbar: { marginTop: HEADER_HEIGHT },
				},
			}}>
			<Table
				stickyHeader
				highlightOnHover
				striped
				tabularNums
				withRowBorders={false}
				styles={{
					// The only line, as the stripes tell the rows apart.
					th: {
						boxShadow:
							"inset 0 -1px 0 light-dark(var(--mantine-color-gray-4), var(--mantine-color-dark-3))",
					},
				}}
				verticalSpacing="xs"
				layout="fixed"
				aria-rowcount={results.length + 1}>
				{/* Positioned as a whole, as only then does its z-index keep it above the rows' checkboxes. */}
				<Table.Thead pos="sticky" top={0}>
					<Table.Tr h={HEADER_HEIGHT} fz="xs" c="dimmed">
						{selection && (
							<Table.Th w={CHECKBOX_COLUMN_WIDTH}>
								<Checkbox
									aria-label="Select all results"
									checked={allSelected}
									indeterminate={someSelected && !allSelected}
									onChange={toggleAll}
								/>
							</Table.Th>
						)}
						<SortableTh
							column="name"
							sort={sort}
							onSortChange={onSortChange}>
							Name
						</SortableTh>
						{shownColumns.map(({ id, label, width, numeric }) =>
							id === "tags" ? (
								<Table.Th key={id} w={width} fw={500}>
									{label}
								</Table.Th>
							) : (
								<SortableTh
									key={id}
									column={id}
									numeric={numeric}
									sort={sort}
									onSortChange={onSortChange}
									w={width}>
									{label}
								</SortableTh>
							),
						)}
					</Table.Tr>
				</Table.Thead>
				<SearchResultRows
					results={results}
					columns={shownColumnIds}
					profileNames={profileNames}
					sourceTitles={sourceTitles}
					initialMeasurements={initialMeasurements}
					onUnmount={onRowsUnmount}
					selectedKeys={selectedKeys}
					selectable={!!selection}
					onToggle={toggleOne}
				/>
			</Table>
		</Table.ScrollContainer>
	);
}
