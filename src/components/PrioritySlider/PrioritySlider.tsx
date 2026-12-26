import { NumberInput, Slider, Stack, Text } from "@mantine/core";
import {
	formatPriorityPercentile,
	PRIORITY_PERCENTILE_DECIMALS,
} from "../../utils/formatPriorityPercentile";
import PriorityNeighborsPreview, {
	PlacedElement,
} from "./PriorityNeighborsPreview";
import styles from "./PrioritySlider.module.css";

interface PrioritySliderProps {
	element: PlacedElement;
	total: number;
	position: number;
	/** `null` until it's worked out. */
	percentile: number | null;
	percentileStep?: number;
	errorMessage: string | null;
	onPositionChange: (value: string | number) => void;
	onPercentileChange: (value: string | number) => void;
	onSliderChange: (value: number) => void;
	onSliderChangeEnd: (value: number) => void;
	/** Focuses the position input on mount. */
	autoFocusPosition?: boolean;
}

/**
 * Position and percentile inputs with a priority slider, shared by `PriorityModal` (moving an element)
 * and the import priority section (placing a new one).
 */
function PrioritySlider({
	element,
	total,
	position,
	percentile,
	percentileStep,
	errorMessage,
	onPositionChange,
	onPercentileChange,
	onSliderChange,
	onSliderChangeEnd,
	autoFocusPosition = false,
}: PrioritySliderProps) {
	return (
		<Stack gap="lg">
			<NumberInput
				label="Position"
				description={`1 (highest priority) – ${total} (lowest priority)`}
				min={1}
				max={total}
				allowDecimal={false}
				value={position}
				onChange={onPositionChange}
				autoFocus={autoFocusPosition}
				data-autofocus={autoFocusPosition || undefined}
			/>
			<NumberInput
				label="Percentile"
				decimalScale={PRIORITY_PERCENTILE_DECIMALS}
				fixedDecimalScale
				suffix="%"
				min={0}
				max={100}
				step={percentileStep}
				value={
					percentile === null
						? ""
						: Math.round(percentile * 100) / 100
				}
				onChange={onPercentileChange}
			/>
			<Stack gap={4} style={{ overflowX: "clip" }}>
				<Slider
					// By position, so a step moves by exactly one element.
					value={position}
					min={1}
					max={Math.max(total, 2)}
					disabled={total <= 1}
					label={
						percentile === null
							? null
							: formatPriorityPercentile(percentile)
					}
					onChange={onSliderChange}
					onChangeEnd={onSliderChangeEnd}
					classNames={{ track: styles["gradient-track"] }}
					styles={{
						bar: { background: "transparent" },
					}}
				/>
				<Text size="xs" c="dimmed">
					Position {position} of {total}
				</Text>
				{errorMessage && (
					<Text size="xs" c="red">
						{errorMessage}
					</Text>
				)}
			</Stack>
			<PriorityNeighborsPreview element={element} position={position} />
		</Stack>
	);
}

export default PrioritySlider;
