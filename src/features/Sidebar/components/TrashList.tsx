import { useVirtualizer } from "@tanstack/react-virtual";
import { useCallback, useState } from "react";
import { TrashedElementDto } from "../../../api/trash/dto/trashedElementDto";
import { useElementParams } from "../../../hooks/useElementParams";
import { useFocusedRow } from "../../../hooks/useFocusedRow";
import DeferredRow from "../../../components/DeferredRow/DeferredRow";
import { useFastScroll } from "../../../hooks/useFastScroll";
import { useVirtualListScroll } from "../../../hooks/useVirtualListScroll";
import TrashRow from "./TrashRow";

/** Rows are measured once mounted, but a guess that is off shifts them as they fill in after a fast scroll. */
const ESTIMATED_ROW_HEIGHT = 44;
const ESTIMATED_ROW_HEIGHT_WITH_COUNTDOWN = 55;
const OVERSCAN_ROWS = 10;
/** `NavLink`'s padding, its 18px icon and the space after it. */
const NAME_INDENT = "calc(var(--mantine-spacing-sm) * 2 + 18px)";

function trashedElementId(item: TrashedElementDto) {
	return item.elementId.id;
}

interface TrashListProps {
	items: TrashedElementDto[];
	retentionDays: number;
	onDelete: (item: TrashedElementDto) => void;
}

/** Mounts only the rows near the sidebar's scroll position. */
function TrashList({ items, retentionDays, onDelete }: TrashListProps) {
	// The virtualizer changes in place, so the compiler would keep showing its first rows.
	"use no memo";

	const selected = useElementParams();
	const [root, setRoot] = useState<HTMLDivElement | null>(null);
	const { viewport, scrollMargin } = useVirtualListScroll(root);
	const { focusProps, rangeExtractor } = useFocusedRow(
		items,
		trashedElementId,
	);

	const getItemKey = useCallback(
		(index: number) => items[index].elementId.id,
		[items],
	);
	const { fastScrolling, observeElementOffset } =
		useFastScroll<HTMLDivElement>();
	// eslint-disable-next-line react-hooks/incompatible-library -- skipped by the directive above
	const virtualizer = useVirtualizer({
		count: items.length,
		getScrollElement: () => viewport,
		estimateSize: () =>
			retentionDays > 0
				? ESTIMATED_ROW_HEIGHT_WITH_COUNTDOWN
				: ESTIMATED_ROW_HEIGHT,
		overscan: OVERSCAN_ROWS,
		scrollMargin,
		getItemKey,
		rangeExtractor,
		observeElementOffset,
		// Or resizing the list as its rows are measured logs a ResizeObserver loop, as the scroll area watches it.
		useAnimationFrameWithResizeObserver: true,
	});

	return (
		<div
			{...focusProps}
			ref={setRoot}
			style={{
				height: virtualizer.getTotalSize(),
				position: "relative",
			}}>
			{virtualizer.getVirtualItems().map(virtualItem => {
				const item = items[virtualItem.index];
				const { elementId } = item;

				return (
					<div
						key={virtualItem.key}
						ref={virtualizer.measureElement}
						data-index={virtualItem.index}
						style={{
							position: "absolute",
							top: 0,
							left: 0,
							width: "100%",
							transform: `translateY(${virtualItem.start - scrollMargin}px)`,
						}}>
						<DeferredRow
							fastScrolling={fastScrolling}
							name={item.name}
							height={virtualItem.size}
							indent={NAME_INDENT}>
							<TrashRow
								item={item}
								active={
									selected?.type === elementId.type &&
									selected?.id === elementId.id
								}
								retentionDays={retentionDays}
								onDelete={onDelete}
							/>
						</DeferredRow>
					</div>
				);
			})}
		</div>
	);
}

export default TrashList;
