import { Table } from "@mantine/core";
import { useVirtualizer, VirtualItem } from "@tanstack/react-virtual";
import {
	ReactNode,
	useCallback,
	useEffectEvent,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { SearchElementResultDto } from "../../api/search/dto/searchElementResultDto";
import { useFocusedRow } from "../../hooks/useFocusedRow";
import { useFastScroll } from "../../hooks/useFastScroll";
import { useVirtualListScroll } from "../../hooks/useVirtualListScroll";
import { elementKey } from "../../utils/elementKey";
import { useIsCoarsePointer } from "../../hooks/useIsCoarsePointer";
import SearchResultRow from "./SearchResultRow";
import { SearchResultColumn } from "./searchResultColumns";

/** Only until a row is mounted to measure, as font sizes vary. */
const ESTIMATED_ROW_HEIGHT = 43;
const OVERSCAN_ROWS = 10;

function resultId(result: SearchElementResultDto) {
	return result.id;
}

interface SpacerRowProps {
	height: number;
	columnCount: number;
}

function SpacerRow({ height, columnCount }: SpacerRowProps) {
	return (
		<tr aria-hidden="true" style={{ height }}>
			<td colSpan={columnCount} style={{ padding: 0 }} />
		</tr>
	);
}

interface SearchResultRowsProps {
	results: SearchElementResultDto[];
	/** The columns after Name, in the order shown. */
	columns: SearchResultColumn[];
	profileNames?: Map<string, string>;
	sourceTitles?: Map<string, string>;
	/** The row heights an earlier mount reported, so its scroll position still means the same rows. */
	initialMeasurements?: VirtualItem[];
	onUnmount?: (measurements: VirtualItem[]) => void;
	selectedKeys: Set<string>;
	selectable: boolean;
	onToggle: (
		result: SearchElementResultDto,
		index: number,
		shiftKey: boolean,
	) => void;
	/** Adds a details button to each row. */
	onShowDetails?: (result: SearchElementResultDto) => void;
}

/** Mounts only the rows near the scroll position; spacer rows stand in for the others. */
export default function SearchResultRows({
	results,
	columns,
	profileNames,
	sourceTitles,
	initialMeasurements,
	onUnmount,
	selectedKeys,
	selectable,
	onToggle,
	onShowDetails,
}: SearchResultRowsProps) {
	// The virtualizer changes in place, so the compiler would keep showing its first rows.
	"use no memo";

	const coarsePointer = useIsCoarsePointer();
	const [root, setRoot] = useState<HTMLTableSectionElement | null>(null);
	const { viewport, scrollMargin } = useVirtualListScroll(root);
	const { focusProps, rangeExtractor } = useFocusedRow(results, resultId);

	const rowHeightRef = useRef(initialMeasurements?.[0]?.size);

	const getItemKey = useCallback(
		(index: number) => results[index].id,
		[results],
	);
	const { fastScrolling, observeElementOffset } =
		useFastScroll<HTMLTableRowElement>();
	// eslint-disable-next-line react-hooks/incompatible-library -- skipped by the directive above
	const virtualizer = useVirtualizer({
		count: results.length,
		getScrollElement: () => viewport,
		estimateSize: () => rowHeightRef.current ?? ESTIMATED_ROW_HEIGHT,
		overscan: OVERSCAN_ROWS,
		scrollMargin,
		getItemKey,
		rangeExtractor,
		observeElementOffset,
		// Or resizing the list as its rows are measured logs a ResizeObserver loop, as the scroll area watches it.
		useAnimationFrameWithResizeObserver: true,
		initialMeasurementsCache: initialMeasurements,
	});

	// A guess that's off, even by 1px, has every newly mounted row move all the rows after it.
	useLayoutEffect(() => {
		if (rowHeightRef.current !== undefined) return;
		const height =
			root?.querySelector<HTMLElement>("tr[data-index]")?.offsetHeight;
		if (!height) return;
		rowHeightRef.current = height;
		virtualizer.measure();
	});

	const reportMeasurements = useEffectEvent(() =>
		onUnmount?.(virtualizer.takeSnapshot()),
	);
	useLayoutEffect(() => () => reportMeasurements(), []);

	const columnCount =
		columns.length + (selectable ? 2 : 1) + (onShowDetails ? 1 : 0);
	const rows: ReactNode[] = [];
	let renderedEnd = scrollMargin;
	for (const item of virtualizer.getVirtualItems()) {
		// A focused row kept far from the window leaves a gap on its other side too.
		if (item.start > renderedEnd) {
			rows.push(
				<SpacerRow
					key={`gap-${item.key}`}
					height={item.start - renderedEnd}
					columnCount={columnCount}
				/>,
			);
		}
		// Striping counts rows, so this keeps a row's stripe as the window moves.
		if ((rows.length + item.index) % 2 !== 0) {
			rows.push(
				<SpacerRow
					key={`stripe-${item.key}`}
					height={0}
					columnCount={columnCount}
				/>,
			);
		}
		const result = results[item.index];
		rows.push(
			<SearchResultRow
				key={item.key}
				result={result}
				index={item.index}
				columns={columns}
				profileNames={profileNames}
				sourceTitles={sourceTitles}
				coarsePointer={coarsePointer}
				selectable={selectable}
				selected={selectedKeys.has(elementKey(result))}
				onToggle={onToggle}
				onShowDetails={onShowDetails}
				rowRef={virtualizer.measureElement}
				fastScrolling={fastScrolling}
				height={item.size}
			/>,
		);
		renderedEnd = item.end;
	}
	const heightBelow = virtualizer.getTotalSize() + scrollMargin - renderedEnd;

	return (
		// In-flow rows would have the browser's scroll anchoring fight the virtualizer's.
		<Table.Tbody
			{...focusProps}
			ref={setRoot}
			style={{ overflowAnchor: "none" }}>
			{rows}
			{rows.length > 0 && heightBelow > 0 && (
				<SpacerRow height={heightBelow} columnCount={columnCount} />
			)}
		</Table.Tbody>
	);
}
