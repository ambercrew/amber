import {
	NameFilter,
	StringFilterOperator,
} from "../../../api/savedQueries/dto/elementFilter";
import TextFilterEditor from "./TextFilterEditor";

const operatorOptions: { value: StringFilterOperator; label: string }[] = [
	{ value: "contains", label: "contains" },
	{ value: "doesNotContain", label: "does not contain" },
	{ value: "equals", label: "equals" },
	{ value: "doesNotEqual", label: "does not equal" },
	{ value: "startsWith", label: "starts with" },
	{ value: "endsWith", label: "ends with" },
];

export default function NameFilterEditor({
	filter,
	onChange,
}: {
	filter: NameFilter;
	onChange: (filter: NameFilter) => void;
}) {
	return (
		<TextFilterEditor
			operator={filter.operator}
			value={filter.value}
			operatorOptions={operatorOptions}
			placeholder="Name"
			onChange={(operator, value) =>
				onChange({ ...filter, operator, value })
			}
		/>
	);
}
