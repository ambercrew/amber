import { useId, useState } from "react";
import {
	Alert,
	Button,
	Group,
	NumberInput,
	RangeSlider,
	SegmentedControl,
	Select,
	Stack,
	Text,
} from "@mantine/core";
import {
	PercentileRangeDto,
	PriorityChangeDto,
} from "../../../../../api/elements/dto/changeElementPrioritiesDto";
import { SearchElementResultDto } from "../../../../../api/search/dto/searchElementResultDto";
import AppModal from "../../../../../components/AppModal/AppModal";
import ModalActions from "../../../../../components/AppModal/ModalActions";
import { countNoun } from "../../../../../utils/countNoun";
import { parseNumberInput } from "../../../../../utils/parseNumberInput";
import {
	formatPriorityPercentile,
	formatPriorityPercentileRange,
	PRIORITY_PERCENTILE_DECIMALS,
} from "../../../../../utils/formatPriorityPercentile";
import { usePriorityPreview } from "../../../hooks/usePriorityPreview";
import PriorityPlanPreview, { LISTED_AT_EACH_END } from "./PriorityPlanPreview";

type Mode = "spread" | "scale";
type Order = "currentPriority" | "given";
type Direction = "raise" | "lower";

const DEFAULT_CHANGE_PERCENT = 50;
/** Raising by 100% would send everything to the very front. */
const MAX_RAISE_PERCENT = 99;
const MAX_LOWER_PERCENT = 900;

/** A range being typed: a bound is kept as typed, since "12." turned into a number would lose its point. */
type RangeDraft = { [bound in keyof PercentileRangeDto]: number | string };

interface SetPriorityModalProps {
	opened: boolean;
	/** The selected elements, in the table's order. */
	elements: SearchElementResultDto[];
	isSaving: boolean;
	onApply: (change: PriorityChangeDto) => void;
	onClose: () => void;
}

/** Changes the priority of many elements at once, showing where they'd go before anything is saved. */
export default function SetPriorityModal({
	opened,
	elements,
	isSaving,
	onApply,
	onClose,
}: SetPriorityModalProps) {
	const [mode, setMode] = useState<Mode>("spread");
	const [range, setRange] = useState<RangeDraft>(() =>
		currentRange(elements),
	);
	const [order, setOrder] = useState<Order>("currentPriority");
	const [direction, setDirection] = useState<Direction>("raise");
	const [changePercent, setChangePercent] = useState<number | null>(
		DEFAULT_CHANGE_PERCENT,
	);

	const maxChange =
		direction === "raise" ? MAX_RAISE_PERCENT : MAX_LOWER_PERCENT;
	const filledRange = parseRange(range);
	const change = getChange();
	const { plan, current, errorMessage } = usePriorityPreview(
		opened && change
			? {
					elementIds: elements.map(({ type, id }) => ({ type, id })),
					change,
				}
			: null,
		LISTED_AT_EACH_END,
	);
	const fittingPlan = !errorMessage && plan?.type === "fits" ? plan : null;

	/** `null` while the range isn't filled in; an empty percentage changes nothing. */
	function getChange(): PriorityChangeDto | null {
		if (mode === "scale")
			return {
				type: direction,
				percent: Math.min(changePercent ?? 0, maxChange),
			};
		return filledRange && { type: "range", order, ...filledRange };
	}

	return (
		<AppModal
			opened={opened}
			onClose={onClose}
			title={`Set priority · ${countNoun(elements.length, "element")}`}
			size="lg"
			fullScreenOnSmallScreen>
			<Stack gap="md" flex={1}>
				<SegmentedControl
					fullWidth
					aria-label="How to change the priority"
					data={[
						{ value: "spread", label: "Set a range" },
						{ value: "scale", label: "Raise or lower" },
					]}
					value={mode}
					onChange={value => setMode(value as Mode)}
				/>
				{mode === "spread" ? (
					<SpreadFields
						range={range}
						onRangeChange={setRange}
						order={order}
						onOrderChange={setOrder}
					/>
				) : (
					<Group gap="xs" align="flex-end" wrap="nowrap">
						<SegmentedControl
							aria-label="Direction"
							data={[
								{ value: "raise", label: "Raise" },
								{ value: "lower", label: "Lower" },
							]}
							value={direction}
							onChange={value => setDirection(value as Direction)}
						/>
						<NumberInput
							label="By"
							suffix="%"
							flex={1}
							min={1}
							max={maxChange}
							allowNegative={false}
							allowDecimal={false}
							value={
								changePercent === null
									? ""
									: Math.min(changePercent, maxChange)
							}
							onChange={value =>
								setChangePercent(parseNumberInput(value))
							}
						/>
					</Group>
				)}
				<Stack gap={4}>
					<PriorityPlanPreview plan={fittingPlan} elements={elements}>
						{!errorMessage && plan?.type === "tooNarrow" && (
							<RangeTooNarrow
								count={elements.length}
								suggestion={plan.suggestion}
								onUse={setRange}
							/>
						)}
						{errorMessage && (
							<Alert
								color="red"
								title="Couldn't work out the priorities">
								{errorMessage}
							</Alert>
						)}
					</PriorityPlanPreview>
					<Text size="xs" c="dimmed">
						Other elements keep their order and shift slightly to
						make room.
					</Text>
				</Stack>
				<ModalActions>
					<Button variant="default" onClick={onClose}>
						Cancel
					</Button>
					<Button
						disabled={!current || !fittingPlan?.changesAnything}
						loading={isSaving}
						onClick={() => change && onApply(change)}>
						Apply
					</Button>
				</ModalActions>
			</Stack>
		</AppModal>
	);
}

interface SpreadFieldsProps {
	range: RangeDraft;
	onRangeChange: (range: RangeDraft) => void;
	order: Order;
	onOrderChange: (order: Order) => void;
}

function SpreadFields({
	range,
	onRangeChange,
	order,
	onOrderChange,
}: SpreadFieldsProps) {
	const orderId = useId();
	const sliderFrom = parseNumberInput(range.from) ?? 0;
	const sliderTo = parseNumberInput(range.to) ?? sliderFrom;
	const percentileProps = {
		suffix: "%",
		min: 0,
		max: 100,
		allowNegative: false,
		decimalScale: PRIORITY_PERCENTILE_DECIMALS,
	};

	return (
		<>
			<Group gap="xs" grow>
				<NumberInput
					label="From"
					{...percentileProps}
					value={rounded(range.from)}
					onChange={from => {
						// The input reports its own rounding too, which isn't an edit.
						if (from !== rounded(range.from))
							onRangeChange({ ...range, from });
					}}
				/>
				<NumberInput
					label="To"
					{...percentileProps}
					value={rounded(range.to)}
					onChange={to => {
						if (to !== rounded(range.to))
							onRangeChange({ ...range, to });
					}}
				/>
			</Group>
			<Stack gap={4}>
				<RangeSlider
					min={0}
					max={100}
					minRange={0}
					label={formatPriorityPercentile}
					thumbFromLabel="From"
					thumbToLabel="To"
					value={[sliderFrom, Math.max(sliderFrom, sliderTo)]}
					onChange={([from, to]) => onRangeChange({ from, to })}
				/>
				<Group justify="space-between" c="dimmed" fz="xs">
					<span>Highest</span>
					<span>Lowest</span>
				</Group>
			</Stack>
			<Group gap="sm" wrap="nowrap">
				<Text component="label" htmlFor={orderId} size="sm" fw={500}>
					Order
				</Text>
				<Select
					id={orderId}
					flex={1}
					data={[
						{ value: "currentPriority", label: "Current priority" },
						{ value: "given", label: "As in the table" },
					]}
					allowDeselect={false}
					value={order}
					onChange={value =>
						onOrderChange(
							value === "given" ? "given" : "currentPriority",
						)
					}
				/>
			</Group>
		</>
	);
}

interface RangeTooNarrowProps {
	count: number;
	suggestion: PercentileRangeDto;
	onUse: (range: PercentileRangeDto) => void;
}

function RangeTooNarrow({ count, suggestion, onUse }: RangeTooNarrowProps) {
	return (
		<Alert color="yellow" title="This range is too narrow">
			<Stack gap="xs" align="flex-start">
				<Text size="sm">
					It has fewer positions than the {count} selected elements.
				</Text>
				<Button
					size="xs"
					variant="default"
					onClick={() => onUse(suggestion)}>
					Use{" "}
					{formatPriorityPercentileRange(
						suggestion.from,
						suggestion.to,
					)}
				</Button>
			</Stack>
		</Alert>
	);
}

/** The percentiles the elements lie between now, which the fields start with. */
function currentRange(elements: SearchElementResultDto[]): PercentileRangeDto {
	let [from, to] = elements.length > 0 ? [100, 0] : [0, 100];
	for (const { priority } of elements) {
		from = Math.min(from, priority.percentile);
		to = Math.max(to, priority.percentile);
	}
	return { from, to };
}

/** The range as numbers, or `null` while a bound is empty. */
function parseRange(range: RangeDraft): PercentileRangeDto | null {
	const from = parseNumberInput(range.from);
	const to = parseNumberInput(range.to);
	return from === null || to === null ? null : { from, to };
}

/** A bound as its field shows it: text being typed is left alone. */
function rounded(bound: number | string): number | string {
	return typeof bound === "string"
		? bound
		: Number(bound.toFixed(PRIORITY_PERCENTILE_DECIMALS));
}
