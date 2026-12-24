import { Group, NumberInput, Stack } from "@mantine/core";
import {
	LapsesFilter,
	RangeFilterOperator,
} from "../../../api/savedQueries/dto/elementFilter";
import { FILTER_EDITOR_WIDTH } from "../constants";
import { parseNumberInput } from "../../../utils/parseNumberInput";
import FilterOperatorSelect from "./FilterOperatorSelect";
import RequiredNumberInput from "../../RequiredNumberInput/RequiredNumberInput";
import { rangeOperatorOptions } from "./rangeOperatorOptions";

export default function LapsesFilterEditor({
	filter,
	onChange,
}: {
	filter: LapsesFilter;
	onChange: (filter: LapsesFilter) => void;
}) {
	const outside = filter.operator === "outside";

	return (
		<Stack gap="xs" w={FILTER_EDITOR_WIDTH}>
			<FilterOperatorSelect
				options={rangeOperatorOptions}
				value={filter.operator}
				onChange={operator =>
					onChange({
						...filter,
						operator: operator as RangeFilterOperator,
					})
				}
			/>
			<Group gap="xs" grow>
				<RequiredNumberInput
					label={outside ? "Below" : "At least"}
					data-autofocus
					min={0}
					value={filter.min}
					onChange={min => onChange({ ...filter, min })}
				/>
				<NumberInput
					label={outside ? "Or above" : "At most"}
					placeholder={outside ? "None" : "Any"}
					min={0}
					allowNegative={false}
					allowDecimal={false}
					value={filter.max ?? ""}
					onChange={value =>
						onChange({ ...filter, max: parseNumberInput(value) })
					}
				/>
			</Group>
		</Stack>
	);
}
