import { useVirtualizer } from "@tanstack/react-virtual";
import { useCallback, useState } from "react";
import { DueElementDto } from "../../../api/study/dto/dueElementDto";
import { useElementParams } from "../../../hooks/useElementParams";
import { useFocusedRow } from "../../../hooks/useFocusedRow";
import DeferredRow from "../../../components/DeferredRow/DeferredRow";
import { useFastScroll } from "../../../hooks/useFastScroll";
import { useVirtualListScroll } from "../../../hooks/useVirtualListScroll";
import useAppSelector from "../../../hooks/useAppSelector";
import { selectStudyReviewedElement } from "../../../stores/study/studySelectors";
import PriorityQueueRow from "./PriorityQueueRow";

/** Rows are measured once mounted, but a guess that is off shifts them as they fill in after a fast scroll. */
const ESTIMATED_ROW_HEIGHT = 36;
const OVERSCAN_ROWS = 10;
/** `NavLink`'s padding, its 18px icon and the space after it. */
const NAME_INDENT = "calc(var(--mantine-spacing-sm) * 2 + 18px)";

function dueElementId(element: DueElementDto) {
	return element.elementId.id;
}

interface PriorityQueueListProps {
	queue: DueElementDto[];
}

/** Mounts only the rows near the sidebar's scroll position. */
function PriorityQueueList({ queue }: PriorityQueueListProps) {
	// The virtualizer changes in place, so the compiler would keep showing its first rows.
	"use no memo";

	// In a session, the element under review, whatever page is open.
	const reviewed = useAppSelector(selectStudyReviewedElement);
	const openElement = useElementParams();
	const selected = reviewed ?? openElement;
	const [root, setRoot] = useState<HTMLDivElement | null>(null);
	const { viewport, scrollMargin } = useVirtualListScroll(root);
	const { focusProps, rangeExtractor } = useFocusedRow(queue, dueElementId);

	const getItemKey = useCallback(
		(index: number) => queue[index].elementId.id,
		[queue],
	);
	const { fastScrolling, observeElementOffset } =
		useFastScroll<HTMLDivElement>();
	// eslint-disable-next-line react-hooks/incompatible-library -- skipped by the directive above
	const virtualizer = useVirtualizer({
		count: queue.length,
		getScrollElement: () => viewport,
		estimateSize: () => ESTIMATED_ROW_HEIGHT,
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
			{virtualizer.getVirtualItems().map(item => {
				const element = queue[item.index];
				const { elementId } = element;
				const isSelected =
					selected?.type === elementId.type &&
					selected?.id === elementId.id;

				return (
					<div
						key={item.key}
						ref={virtualizer.measureElement}
						data-index={item.index}
						style={{
							position: "absolute",
							top: 0,
							left: 0,
							width: "100%",
							transform: `translateY(${item.start - scrollMargin}px)`,
						}}>
						<DeferredRow
							fastScrolling={fastScrolling}
							name={element.title}
							height={item.size}
							indent={NAME_INDENT}>
							<PriorityQueueRow
								element={element}
								active={isSelected}
							/>
						</DeferredRow>
					</div>
				);
			})}
		</div>
	);
}

export default PriorityQueueList;
