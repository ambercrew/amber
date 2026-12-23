import { Stack } from "@mantine/core";
import TagInput from "../../TagInput/TagInput";
import { TagsFilter } from "../../../api/savedSearches/dto/elementFilter";
import { FILTER_EDITOR_WIDTH } from "../constants";
import FilterOperatorSelect from "./FilterOperatorSelect";

const operatorOptions = [
	{ value: "isAnyOf", label: "is any of" },
	{ value: "isNoneOf", label: "is none of" },
	{ value: "isAllOf", label: "is all of" },
];

export default function TagsFilterEditor({
	filter,
	onChange,
}: {
	filter: TagsFilter;
	onChange: (filter: TagsFilter) => void;
}) {
	return (
		<Stack gap="xs" w={FILTER_EDITOR_WIDTH}>
			<FilterOperatorSelect
				options={operatorOptions}
				value={filter.operator}
				onChange={operator =>
					onChange({
						...filter,
						operator: operator as TagsFilter["operator"],
					})
				}
			/>
			<TagInput
				placeholder="Add tags"
				// In a portal, picking a tag would count as a click outside and close the filter.
				comboboxProps={{ withinPortal: false }}
				data-autofocus
				value={filter.tags}
				onChange={tags => onChange({ ...filter, tags })}
			/>
		</Stack>
	);
}
