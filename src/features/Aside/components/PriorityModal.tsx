import { useEffect } from "react";
import { Text } from "@mantine/core";
import AppModal from "../../../components/AppModal/AppModal";
import PrioritySlider from "../../../components/PrioritySlider/PrioritySlider";
import { usePriorityControls } from "../../../components/PrioritySlider/usePriorityControls";
import { setElementPriorityByPosition } from "../../../api/elements/api/elementsApi";
import useAppDispatch from "../../../hooks/useAppDispatch";
import useAppSelector from "../../../hooks/useAppSelector";
import { closePriorityModal } from "../../../stores/app/appReducer";
import { selectIsPriorityModalOpened } from "../../../stores/app/appSelectors";
import { loadElementDetailsAction } from "../../../stores/elementDetails/elementDetailsActions";
import { selectCurrentElementDetails } from "../../../stores/elementDetails/elementDetailsSelectors";
import { selectCurrentElement } from "../../../stores/elements/elementsSelectors";
import { ElementId } from "../../../types/elements/elementId";
import { PRIORITY_CHANGED } from "../../../types/events/priorityChangedEvent";

interface PriorityModalBodyProps {
	elementId: ElementId;
	elementName: string;
	total: number;
	position: number;
	percentile: number;
	/** Reloads the element's details. */
	onCommitted: () => Promise<void>;
}

function PriorityModalBody({
	elementId,
	elementName,
	total,
	position,
	percentile,
	onCommitted,
}: PriorityModalBodyProps) {
	const controls = usePriorityControls({
		elementId,
		position,
		percentile,
		onCommit: async newPosition => {
			await setElementPriorityByPosition(elementId, newPosition);
			window.dispatchEvent(new Event(PRIORITY_CHANGED));
			await onCommitted();
		},
	});

	return (
		<PrioritySlider
			element={{ id: elementId, type: elementId.type, name: elementName }}
			total={total}
			position={controls.position}
			percentile={controls.percentile}
			percentileStep={controls.percentileStep}
			errorMessage={controls.errorMessage}
			onPositionChange={controls.handlePositionChange}
			onPercentileChange={controls.handlePercentileChange}
			onSliderChange={controls.handleSliderChange}
			onSliderChangeEnd={controls.handleSliderChangeEnd}
			autoFocusPosition
		/>
	);
}

function PriorityModal() {
	const opened = useAppSelector(selectIsPriorityModalOpened);
	const currentElement = useAppSelector(selectCurrentElement);
	const details = useAppSelector(selectCurrentElementDetails);
	const dispatch = useAppDispatch();
	const elementId = currentElement?.data.meta.elementId ?? null;

	useEffect(() => {
		if (!opened || !elementId) return;
		void dispatch(loadElementDetailsAction(elementId));
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [opened, elementId]);

	return (
		<AppModal
			opened={opened}
			onClose={() => dispatch(closePriorityModal())}
			title="Set priority">
			{elementId && details ? (
				<PriorityModalBody
					// Not by position, as remounting after each save would move the focus.
					key={elementId.id}
					elementId={elementId}
					elementName={currentElement?.data.meta.name ?? ""}
					total={details.priority.total}
					position={details.priority.position}
					percentile={details.priority.percentile}
					onCommitted={() =>
						dispatch(loadElementDetailsAction(elementId))
					}
				/>
			) : (
				<Text size="sm" c="dimmed">
					Loading…
				</Text>
			)}
		</AppModal>
	);
}

export default PriorityModal;
