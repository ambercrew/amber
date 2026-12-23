import { Group, Mark, NavLink, Text } from "@mantine/core";
import { CollapsedIcon, ExpandedIcon } from "../../../../config/icons";
import { useVirtualizer } from "@tanstack/react-virtual";
import { memo, useCallback, useState } from "react";
import {
	ContentMatchDto,
	ElementContentMatchesDto,
} from "../../../../api/search/dto/searchContentResponseDto";
import CountBadge from "../../../../components/CountBadge/CountBadge";
import ElementNodeIcon from "../../../../components/ElementNodeIcon/ElementNodeIcon";
import HoverTooltip from "../../../../components/AppTooltip/HoverTooltip";
import DeferredRow from "../../../../components/DeferredRow/DeferredRow";
import { useFastScroll } from "../../../../hooks/useFastScroll";
import { useVirtualListScroll } from "../../../../hooks/useVirtualListScroll";
import { SearchResultRow } from "../../utils/flattenSearchResults";

const ICON_SIZE = 16;
const CARET_SIZE = 12;
// Rows are one line each, so fixed heights spare measuring and keep the scrollbar from shifting.
const ELEMENT_ROW_HEIGHT = 30;
const MATCH_ROW_HEIGHT = 26;
const OVERSCAN_ROWS = 10;
/** Lines a match up under its element's name, past the caret and icon. */
const MATCH_INDENT = 46;
/** `NavLink`'s padding, the caret and icon, and the space around them. */
const ELEMENT_INDENT = `calc(var(--mantine-spacing-sm) * 2 + ${CARET_SIZE + ICON_SIZE + 4}px)`;

interface GlobalSearchResultsProps {
	rows: SearchResultRow[];
	selectedKey: string | null;
	onToggleElement: (elementId: string) => void;
	onOpenMatch: (
		element: ElementContentMatchesDto,
		match: ContentMatchDto,
	) => void;
}

function matchContext({ before, text, after }: ContentMatchDto) {
	return `${before}${text}${after}`;
}

function matchCountLabel(count: number) {
	return count === 1 ? "1 match" : `${count} matches`;
}

interface SearchResultRowContentProps {
	row: SearchResultRow;
	selected: boolean;
	onToggleElement: GlobalSearchResultsProps["onToggleElement"];
	onOpenMatch: GlobalSearchResultsProps["onOpenMatch"];
}

function SearchResultRowView({
	row,
	selected,
	onToggleElement,
	onOpenMatch,
}: SearchResultRowContentProps) {
	return row.kind === "element" ? (
		<NavLink
			component="button"
			type="button"
			h="100%"
			py={0}
			// The badge alone would be read as a bare number.
			aria-label={`${row.element.name}, ${matchCountLabel(row.element.matches.length)}`}
			label={
				<HoverTooltip label={row.element.name} multiline maw={320}>
					<Text size="sm" fw={500} truncate="end">
						{row.element.name}
					</Text>
				</HoverTooltip>
			}
			aria-expanded={!row.collapsed}
			leftSection={
				<Group gap={4} wrap="nowrap">
					{row.collapsed ? (
						<CollapsedIcon size={CARET_SIZE} />
					) : (
						<ExpandedIcon size={CARET_SIZE} />
					)}
					<ElementNodeIcon
						type={row.element.elementId.type}
						size={ICON_SIZE}
					/>
				</Group>
			}
			rightSection={<CountBadge count={row.element.matches.length} />}
			onClick={() => onToggleElement(row.element.elementId.id)}
		/>
	) : (
		<NavLink
			component="button"
			type="button"
			h="100%"
			py={0}
			pl={MATCH_INDENT}
			active={selected}
			aria-current={selected ? "true" : undefined}
			label={
				<HoverTooltip
					label={matchContext(row.match)}
					multiline
					maw={320}>
					<Text size="sm" truncate="end">
						{row.match.before}
						<Mark>{row.match.text}</Mark>
						{row.match.after}
					</Text>
				</HoverTooltip>
			}
			onClick={() => onOpenMatch(row.element, row.match)}
		/>
	);
}

/** Memoized, so scrolling renders only the rows it mounts, not every row already shown. */
const SearchResultRowContent = memo(SearchResultRowView);

/** Mounts only the rows near the panel's scroll position. */
function GlobalSearchResults({
	rows,
	selectedKey,
	onToggleElement,
	onOpenMatch,
}: GlobalSearchResultsProps) {
	// The virtualizer changes in place, so the compiler would keep showing its first rows.
	"use no memo";

	const [root, setRoot] = useState<HTMLDivElement | null>(null);
	const { viewport, scrollMargin } = useVirtualListScroll(root);
	const getItemKey = useCallback((index: number) => rows[index].key, [rows]);
	const estimateSize = useCallback(
		(index: number) =>
			rows[index].kind === "element"
				? ELEMENT_ROW_HEIGHT
				: MATCH_ROW_HEIGHT,
		[rows],
	);
	const { fastScrolling, observeElementOffset } =
		useFastScroll<HTMLDivElement>();
	// eslint-disable-next-line react-hooks/incompatible-library -- skipped by the directive above
	const virtualizer = useVirtualizer({
		count: rows.length,
		getScrollElement: () => viewport,
		estimateSize,
		overscan: OVERSCAN_ROWS,
		scrollMargin,
		getItemKey,
		observeElementOffset,
	});

	return (
		<div
			ref={setRoot}
			style={{
				height: virtualizer.getTotalSize(),
				position: "relative",
			}}>
			{virtualizer.getVirtualItems().map(item => {
				const row = rows[item.index];
				return (
					<div
						key={item.key}
						data-index={item.index}
						style={{
							position: "absolute",
							top: 0,
							left: 0,
							width: "100%",
							height: item.size,
							transform: `translateY(${item.start - scrollMargin}px)`,
						}}>
						<DeferredRow
							fastScrolling={fastScrolling}
							name={
								row.kind === "element"
									? row.element.name
									: matchContext(row.match)
							}
							height={item.size}
							indent={
								row.kind === "element"
									? ELEMENT_INDENT
									: MATCH_INDENT
							}>
							<SearchResultRowContent
								row={row}
								selected={row.key === selectedKey}
								onToggleElement={onToggleElement}
								onOpenMatch={onOpenMatch}
							/>
						</DeferredRow>
					</div>
				);
			})}
		</div>
	);
}

export default GlobalSearchResults;
