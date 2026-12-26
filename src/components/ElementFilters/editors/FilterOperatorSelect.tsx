import { Select } from "@mantine/core";

export interface FilterOperatorOption {
	value: string;
	label: string;
}

interface FilterOperatorSelectProps {
	/** Each followed by its opposite, if it has one. */
	options: FilterOperatorOption[];
	value: string;
	onChange: (value: string) => void;
	/** Marks this as the field a focus-trapping popover focuses on open. */
	autoFocus?: boolean;
}

export default function FilterOperatorSelect({
	options,
	value,
	onChange,
	autoFocus,
}: FilterOperatorSelectProps) {
	return (
		<Select
			data={options}
			value={value}
			allowDeselect={false}
			data-autofocus={autoFocus ? true : undefined}
			comboboxProps={{ withinPortal: false }}
			onChange={next => next && onChange(next)}
		/>
	);
}
