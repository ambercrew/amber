import { TextInput } from "@mantine/core";
import { AnyElementDto } from "../../../api/elements/dto/anyElementDto";
import ElementNodeIcon from "../../../components/ElementNodeIcon/ElementNodeIcon";
import { elementTypeOptions } from "../../../utils/elementTypeOptions";
import CardTypeField from "./CardTypeField";
import InfoField from "./InfoField";

interface ElementTypeFieldProps {
	element: AnyElementDto;
	/** The `storageKey` of the group it's in, opened when a card's type is asked for. */
	groupKey: string;
}

/** What kind of element it is, a field alike for every element, read-only but for a card's type. */
export default function ElementTypeField({
	element,
	groupKey,
}: ElementTypeFieldProps) {
	if (element.type === "card")
		return (
			<CardTypeField
				key={`card-type-${element.data.meta.elementId.id}`}
				card={element.data}
				groupKey={groupKey}
			/>
		);
	const label = elementTypeOptions.find(
		option => option.value === element.type,
	)?.label;
	return (
		<InfoField label="Type">
			<TextInput
				size="sm"
				aria-label="Type"
				readOnly
				value={label}
				leftSection={<ElementNodeIcon type={element.type} size={16} />}
			/>
		</InfoField>
	);
}
