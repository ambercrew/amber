import { Stack } from "@mantine/core";
import { DateInput, DatePickerInput } from "@mantine/dates";
import { DateFilter } from "../../../api/savedSearches/dto/elementFilter";
import { FILTER_EDITOR_WIDTH } from "../constants";
import FilterOperatorSelect from "./FilterOperatorSelect";
import RequiredNumberInput from "./RequiredNumberInput";

const operatorOptions = [
	{ value: "today", label: "today" },
	{ value: "withinDays", label: "within" },
	{ value: "before", label: "before" },
	{ value: "after", label: "after" },
	{ value: "between", label: "between" },
];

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
				options={
					missingLabel
						? [
								...operatorOptions,
								{ value: "never", label: missingLabel },
							]
						: operatorOptions
				}
				value={filter.operator}
				// These have no value field, so the operator is the field to focus.
				autoFocus={
					filter.operator === "today" || filter.operator === "never"
				}
				onChange={operator =>
					onChange({
						...filter,
						operator: operator as DateFilter["operator"],
						// As shown in its field, since it filters nothing without one.
						days:
							operator === "withinDays"
								? (filter.days ?? 1)
								: filter.days,
					})
				}
			/>
			{filter.operator === "withinDays" && (
				<RequiredNumberInput
					label="Days"
					data-autofocus
					min={1}
					value={filter.days ?? 1}
					onChange={days => onChange({ ...filter, days })}
				/>
			)}
			{(filter.operator === "before" || filter.operator === "after") && (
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
