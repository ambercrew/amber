import { useState } from "react";
import { NumberInput, NumberInputProps } from "@mantine/core";
import { parseNumberInput } from "../../../utils/parseNumberInput";

interface RequiredNumberInputProps extends Omit<
	NumberInputProps,
	"value" | "onChange" | "onBlur" | "min"
> {
	value: number;
	/** The least it can be, and what it counts as while empty. */
	min: number;
	onChange: (value: number) => void;
}

/** A whole number that can be emptied while typing another, showing `min` again when left empty. */
export default function RequiredNumberInput({
	value,
	min,
	onChange,
	...props
}: RequiredNumberInputProps) {
	const [empty, setEmpty] = useState(false);

	return (
		<NumberInput
			{...props}
			min={min}
			allowNegative={false}
			allowDecimal={false}
			value={empty ? "" : value}
			onChange={next => {
				const parsed = parseNumberInput(next);
				setEmpty(parsed === null);
				onChange(parsed ?? min);
			}}
			onBlur={() => setEmpty(false)}
		/>
	);
}
