import { useState } from "react";
import { Group, Stack, Text } from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { localToday } from "../../../../../utils/localDay";
import {
	DueSpreadPlanResponseDto,
	SpreadDueDatesRequestDto,
} from "../../../../../api/study/dto/dueSpreadDto";
import ConfirmModal from "../../../../../components/AppModal/ConfirmModal";
import RequiredNumberInput from "../../../../../components/RequiredNumberInput/RequiredNumberInput";
import { ElementId } from "../../../../../types/elements/elementId";
import { countNoun } from "../../../../../utils/countNoun";
import { useDueSpreadPreview } from "../../../hooks/useDueSpreadPreview";

const DEFAULT_DAYS = 14;
const MAX_DAYS = 365;

function describePlan({
	count,
	leastPerDay,
	mostPerDay,
}: DueSpreadPlanResponseDto): string {
	if (count === 0) return "None of the selected elements can be due.";
	const perDay =
		leastPerDay === mostPerDay
			? `${mostPerDay}`
			: leastPerDay === 0
				? "at most 1"
				: `${leastPerDay}–${mostPerDay}`;
	return `${countNoun(count, "element")}, ${perDay} a day, highest priority first.`;
}

interface SpreadDueDatesModalProps {
	opened: boolean;
	elementIds: ElementId[];
	onSpread: (request: SpreadDueDatesRequestDto) => void;
	onClose: () => void;
}

/** Makes many elements due evenly over some days, rather than all on one. */
export default function SpreadDueDatesModal({
	opened,
	elementIds,
	onSpread,
	onClose,
}: SpreadDueDatesModalProps) {
	const today = localToday();
	const [firstDay, setFirstDay] = useState(today);
	const [typedDays, setTypedDays] = useState(DEFAULT_DAYS);
	// The field only clamps once it's left.
	const days = Math.min(typedDays, MAX_DAYS);
	const { plan, errorMessage } = useDueSpreadPreview(
		opened ? { elementIds, days } : null,
	);

	return (
		<ConfirmModal
			opened={opened}
			title="Spread due dates"
			confirmLabel="Spread"
			confirmDisabled={!plan || plan.count === 0}
			onConfirm={() => onSpread({ elementIds, firstDay, days })}
			onClose={onClose}>
			<Stack gap="sm">
				<Group gap="xs" grow align="flex-start">
					<DateInput
						label="Starting"
						value={firstDay}
						onChange={value => setFirstDay(value ?? today)}
						minDate={today}
						popoverProps={{ returnFocus: true }}
					/>
					<RequiredNumberInput
						label="Over"
						data-autofocus
						suffix={days === 1 ? " day" : " days"}
						min={1}
						max={MAX_DAYS}
						value={typedDays}
						onChange={setTypedDays}
					/>
				</Group>
				{errorMessage ? (
					<Text size="sm" c="red">
						{errorMessage}
					</Text>
				) : (
					<Text size="sm" role="status">
						{plan ? describePlan(plan) : "…"}
					</Text>
				)}
				{!!plan?.skipped && (
					<Text size="xs" c="dimmed">
						{plan.skipped} skipped: folders, suspended and finished
						elements are never due.
					</Text>
				)}
			</Stack>
		</ConfirmModal>
	);
}
