import { CardTypeFilter } from "../../../api/savedSearches/dto/elementFilter";
import { cardTypeOptions } from "../../../utils/cardTypeOptions";
import SelectFilterEditor from "./SelectFilterEditor";

export default function CardTypeFilterEditor({
	filter,
	onChange,
}: {
	filter: CardTypeFilter;
	onChange: (filter: CardTypeFilter) => void;
}) {
	return (
		<SelectFilterEditor
			operator={filter.operator}
			values={filter.types}
			data={cardTypeOptions}
			placeholder="Select card types"
			onChange={(operator, types) =>
				onChange({ ...filter, operator, types })
			}
		/>
	);
}
