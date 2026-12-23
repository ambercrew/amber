import {
	Anchor,
	Badge,
	Box,
	Checkbox,
	Group,
	Table,
	Text,
} from "@mantine/core";
import { CSSProperties, memo, MouseEvent as ReactMouseEvent, Ref } from "react";
import { Link } from "react-router";
import { SearchElementResultDto } from "../../api/search/dto/searchElementResultDto";
import ElementNodeIcon from "../ElementNodeIcon/ElementNodeIcon";
import { useRowShown } from "../../hooks/useRowShown";
import { paths } from "../../paths";
import {
	ElementStatus,
	elementStatusOptions,
} from "../../types/study/elementStatus";
import { elementTypeOptions } from "../../utils/elementTypeOptions";
import { formatPriorityPercentile } from "../../utils/formatPriorityPercentile";
import CellTooltip from "./CellTooltip";
import { numericColumns, SearchResultColumn } from "./searchResultColumns";

const NO_VALUE = "—";

/** Made once: a new format per cell slows scrolling. */
const dayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

function elementTypeLabel(type: SearchElementResultDto["type"]): string {
	return (
		elementTypeOptions.find(option => option.value === type)?.label ?? type
	);
}

/** The day, with the exact time in its tooltip. */
function DateCell({
	value,
	coarsePointer,
}: {
	value: string | null;
	coarsePointer: boolean;
}) {
	if (!value) return NO_VALUE;
	const date = new Date(value);
	return (
		<CellTooltip
			getLabel={() => date.toLocaleString()}
			coarsePointer={coarsePointer}
			touch>
			{dayFormat.format(date)}
		</CellTooltip>
	);
}

function statusLabel(status: ElementStatus | null): string {
	return (
		elementStatusOptions.find(option => option.value === status)?.label ??
		NO_VALUE
	);
}

interface NameCellProps {
	name: string | undefined;
	coarsePointer: boolean;
}

/** A name on one line, whole in its tooltip. */
function NameCell({ name, coarsePointer }: NameCellProps) {
	if (!name) return NO_VALUE;
	return (
		<CellTooltip getLabel={() => name} coarsePointer={coarsePointer} touch>
			<Text size="sm" truncate>
				{name}
			</Text>
		</CellTooltip>
	);
}

/** The first tag and how many more there are, so a row stays one line high; all of them in its tooltip. */
function TagsCell({
	tags,
	coarsePointer,
}: {
	tags: string[];
	coarsePointer: boolean;
}) {
	if (tags.length === 0) return null;
	return (
		<CellTooltip
			getLabel={() => tags.join(", ")}
			coarsePointer={coarsePointer}
			touch>
			<Group gap={4} wrap="nowrap">
				<Badge variant="light" size="sm" miw={0}>
					{tags[0]}
				</Badge>
				{tags.length > 1 && (
					<Text size="xs" c="dimmed">
						+{tags.length - 1}
					</Text>
				)}
			</Group>
		</CellTooltip>
	);
}

interface ResultCellProps {
	coarsePointer: boolean;
	column: SearchResultColumn;
	result: SearchElementResultDto;
	profileNames?: Map<string, string>;
	sourceTitles?: Map<string, string>;
}

function ResultCell({
	coarsePointer,
	column,
	result,
	profileNames,
	sourceTitles,
}: ResultCellProps) {
	switch (column) {
		case "type":
			return elementTypeLabel(result.type);
		case "status":
			return statusLabel(result.status);
		case "priority":
			return formatPriorityPercentile(result.priority.percentile);
		case "due":
			return (
				<DateCell value={result.due} coarsePointer={coarsePointer} />
			);
		case "lastReviewed":
			return (
				<DateCell
					value={result.lastReviewed}
					coarsePointer={coarsePointer}
				/>
			);
		case "lapses":
			return result.lapses ?? NO_VALUE;
		case "studyProfile":
			return (
				<NameCell
					coarsePointer={coarsePointer}
					name={profileNames?.get(result.studyProfileId ?? "")}
				/>
			);
		case "source":
			return (
				<NameCell
					coarsePointer={coarsePointer}
					name={sourceTitles?.get(
						result.bibliographicalSourceId ?? "",
					)}
				/>
			);
		case "created":
			return (
				<DateCell
					value={result.createdAt}
					coarsePointer={coarsePointer}
				/>
			);
		case "modified":
			return (
				<DateCell
					value={result.modifiedAt}
					coarsePointer={coarsePointer}
				/>
			);
		case "tags":
			return (
				<TagsCell tags={result.tags} coarsePointer={coarsePointer} />
			);
	}
}

/** The name where a full row has it, past the cell's padding, the 16px icon and the gap. */
const NAME_ONLY_STYLE: CSSProperties = {
	padding: "0 var(--mantine-spacing-xs)",
	paddingInlineStart: "calc(var(--mantine-spacing-xs) * 2 + 16px)",
	overflow: "hidden",
	textOverflow: "ellipsis",
	whiteSpace: "nowrap",
};

/** Half the badges' own tint, so a selected row's tags still stand out. */
const SELECTED_BACKGROUND =
	"color-mix(in srgb, var(--mantine-primary-color-light) 50%, transparent)";

interface FullRowProps {
	result: SearchElementResultDto;
	index: number;
	columns: SearchResultColumn[];
	profileNames?: Map<string, string>;
	sourceTitles?: Map<string, string>;
	/** Read once by the table, as a media query per row slows scrolling. */
	coarsePointer: boolean;
	selectable: boolean;
	selected: boolean;
	onToggle: (
		result: SearchElementResultDto,
		index: number,
		shiftKey: boolean,
	) => void;
	rowRef: Ref<HTMLTableRowElement>;
}

function FullRow({
	result,
	index,
	columns,
	profileNames,
	sourceTitles,
	coarsePointer,
	selectable,
	selected,
	onToggle,
	rowRef,
}: FullRowProps) {
	/** The whole row is its checkbox's target, but for the name's link and the checkbox itself. */
	function handleClick(event: ReactMouseEvent<HTMLTableRowElement>) {
		if ((event.target as Element).closest("a, input")) return;
		// Dragging over text, or double-clicking a word, is to copy it.
		if (!event.shiftKey && window.getSelection()?.isCollapsed === false)
			return;
		onToggle(result, index, event.shiftKey);
	}

	return (
		// The header is row 1, and only some rows exist in the DOM.
		<Table.Tr
			ref={rowRef}
			data-index={index}
			aria-rowindex={index + 2}
			bg={selected ? SELECTED_BACKGROUND : undefined}
			onClick={selectable ? handleClick : undefined}
			onMouseDown={event => {
				// Else Shift+click selects the text between the rows too.
				if (selectable && event.shiftKey) event.preventDefault();
			}}>
			{selectable && (
				<Table.Td>
					<Checkbox
						aria-label={`Select ${result.name}`}
						checked={selected}
						onChange={event =>
							onToggle(
								result,
								index,
								(event.nativeEvent as MouseEvent).shiftKey,
							)
						}
					/>
				</Table.Td>
			)}
			<Table.Td>
				<Group gap="xs" wrap="nowrap">
					{/* Keeps its size when the column is too narrow for the name. */}
					<Box flex="none">
						<CellTooltip
							getLabel={() => elementTypeLabel(result.type)}
							coarsePointer={coarsePointer}
							touch>
							<span
								role="img"
								aria-label={elementTypeLabel(result.type)}
								style={{ display: "flex" }}>
								<ElementNodeIcon type={result.type} size={16} />
							</span>
						</CellTooltip>
					</Box>
					<CellTooltip
						getLabel={() => result.name}
						coarsePointer={coarsePointer}>
						<Anchor
							display="block"
							component={Link}
							to={paths.element(result.type, result.id)}
							size="sm"
							c="inherit"
							underline="hover"
							// Mantine links keep the normal cursor, but here it tells the link from the row, which selects.
							style={{ cursor: "pointer" }}
							truncate>
							{result.name}
						</Anchor>
					</CellTooltip>
				</Group>
			</Table.Td>
			{columns.map(column => (
				<Table.Td
					key={column}
					ta={numericColumns.has(column) ? "right" : undefined}>
					<ResultCell
						coarsePointer={coarsePointer}
						column={column}
						result={result}
						profileNames={profileNames}
						sourceTitles={sourceTitles}
					/>
				</Table.Td>
			))}
		</Table.Tr>
	);
}

interface SearchResultRowProps extends FullRowProps {
	/** From `useFastScroll`. */
	fastScrolling: boolean;
	/** In px, for the row while it shows only its name. */
	height: number;
}

/** Only the row's name while it's scrolled past too fast to read, as a full row's cells take long to mount. */
function SearchResultRow({
	fastScrolling,
	height,
	...row
}: SearchResultRowProps) {
	const shown = useRowShown(fastScrolling);
	if (shown) return <FullRow {...row} />;

	const { result, index, columns, selectable, selected, rowRef } = row;
	return (
		<Table.Tr
			ref={rowRef}
			data-index={index}
			aria-rowindex={index + 2}
			h={height}
			bg={selected ? SELECTED_BACKGROUND : undefined}>
			{selectable && <td />}
			<td style={NAME_ONLY_STYLE}>{result.name}</td>
			{columns.length > 0 && <td colSpan={columns.length} />}
		</Table.Tr>
	);
}

// The list re-renders on every scroll step, which shouldn't reach rows that stay.
export default memo(SearchResultRow);
