import { Stack, TextInput } from "@mantine/core";
import { FILTER_EDITOR_WIDTH } from "../constants";
import FilterOperatorSelect from "./FilterOperatorSelect";

/** Shared editor for the filters comparing text with what's typed. */
export default function TextFilterEditor<T extends string>({
	operator,
	value,
	operatorOptions,
	placeholder,
	onChange,
}: {
	operator: T;
	value: string;
	operatorOptions: { value: T; label: string }[];
	placeholder: string;
	onChange: (operator: T, value: string) => void;
}) {
	return (
		<Stack gap="xs" w={FILTER_EDITOR_WIDTH}>
			<FilterOperatorSelect
				options={operatorOptions}
				value={operator}
				onChange={next => onChange(next as T, value)}
			/>
			<TextInput
				placeholder={placeholder}
				data-autofocus
				value={value}
				onChange={event =>
					onChange(operator, event.currentTarget.value)
				}
			/>
		</Stack>
	);
}
