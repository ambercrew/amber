import { Stack } from "@mantine/core";
import { DateInput, DatePickerInput } from "@mantine/dates";
import { DateFilter } from "../../../api/savedQueries/dto/elementFilter";
import { FILTER_EDITOR_WIDTH } from "../constants";
import FilterOperatorSelect from "./FilterOperatorSelect";
import RequiredNumberInput from "../../RequiredNumberInput/RequiredNumberInput";

const todayOption = { value: "today", label: "today" };
const operatorOptions = [
	{ value: "withinDays", label: "within" },
	{ value: "moreThanDaysAgo", label: "more than" },
	{ value: "on", label: "on" },
	{ value: "before", label: "before" },
	{ value: "after", label: "after" },
	{ value: "between", label: "between" },
];

const overdueOptions = [
	{ value: "todayOrOverdue", label: "today or overdue" },
	{ value: "overdue", label: "overdue" },
];

/** The operators that need nothing more than themselves. */
const valuelessOperators: ReadonlySet<DateFilter["operator"]> = new Set([
	"today",
	"overdue",
	"todayOrOverdue",
	"never",
]);

// How a missing date reads, for the dates that can be.
const missingDateLabels: Partial<Record<DateFilter["field"], string>> = {
	dueDate: "is not set",
	lastReviewedDate: "never",
};

export default function DateFilterEditor({
	filter,
	onChange,
}: {
	filter: DateFilter;
	onChange: (filter: DateFilter) => void;
}) {
	const missingLabel = missingDateLabels[filter.field];

	return (
		<Stack gap="xs" w={FILTER_EDITOR_WIDTH}>
			<FilterOperatorSelect
				options={[
					todayOption,
					...(filter.field === "dueDate" ? overdueOptions : []),
					...operatorOptions,
					...(missingLabel
						? [{ value: "never", label: missingLabel }]
						: []),
				]}
				value={filter.operator}
				// These have no value field, so the operator is the field to focus.
				autoFocus={valuelessOperators.has(filter.operator)}
				onChange={operator =>
					onChange({
						...filter,
						operator: operator as DateFilter["operator"],
						// As shown in its field, since it filters nothing without one.
						days:
							operator === "withinDays" ||
							operator === "moreThanDaysAgo"
								? (filter.days ?? 1)
								: filter.days,
					})
				}
			/>
			{(filter.operator === "withinDays" ||
				filter.operator === "moreThanDaysAgo") && (
				<RequiredNumberInput
					label={
						filter.operator === "withinDays" ? "Days" : "Days ago"
					}
					data-autofocus
					min={1}
					value={filter.days ?? 1}
					onChange={days => onChange({ ...filter, days })}
				/>
			)}
			{(filter.operator === "on" ||
				filter.operator === "before" ||
				filter.operator === "after") && (
				<DateInput
					label="Date"
					data-autofocus
					value={filter.from}
					onChange={value => onChange({ ...filter, from: value })}
					popoverProps={{ withinPortal: false }}
				/>
			)}
			{filter.operator === "between" && (
				<DatePickerInput
					type="range"
					label="Date range"
					data-autofocus
					value={[filter.from, filter.to]}
					onChange={([from, to]) => onChange({ ...filter, from, to })}
					popoverProps={{ withinPortal: false }}
				/>
			)}
		</Stack>
	);
}
