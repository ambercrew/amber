import {
	ContentFilter,
	ContentFilterOperator,
} from "../../../api/savedQueries/dto/elementFilter";
import TextFilterEditor from "./TextFilterEditor";

const operatorOptions: { value: ContentFilterOperator; label: string }[] = [
	{ value: "contains", label: "contains" },
	{ value: "doesNotContain", label: "does not contain" },
];

export default function ContentFilterEditor({
	filter,
	onChange,
}: {
	filter: ContentFilter;
	onChange: (filter: ContentFilter) => void;
}) {
	return (
		<TextFilterEditor
			operator={filter.operator}
			value={filter.value}
			operatorOptions={operatorOptions}
			placeholder="Text"
			onChange={(operator, value) =>
				onChange({ ...filter, operator, value })
			}
		/>
	);
}
