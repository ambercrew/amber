import { ReactNode, useRef, useState } from "react";
import { Group } from "@mantine/core";
import {
	ElementFilter,
	ElementFilterField,
} from "../../api/savedSearches/dto/elementFilter";
import { BibliographicalSourceResponseDto } from "../../api/bibliographicalSources/dto/bibliographicalSourceDto";
import { StudyProfileDto } from "../../api/study/dto/studyProfileDto";
import { createDefaultFilter } from "./utils/createDefaultFilter";
import FilterChip from "./FilterChip";
import AddFilterMenu from "./AddFilterMenu";

/** Editable row of element filter chips, plus a menu to add another. */
export default function ElementFilters({
	filters,
	onChange,
	sources,
	profiles,
	leading,
}: {
	filters: ElementFilter[];
	onChange: (filters: ElementFilter[]) => void;
	sources: BibliographicalSourceResponseDto[];
	profiles: StudyProfileDto[];
	/** Shown before the first filter, wrapping along with them. */
	leading?: ReactNode;
}) {
	const [justAddedId, setJustAddedId] = useState<string | null>(null);

	const addButtonRef = useRef<HTMLButtonElement>(null);

	function handleAdd(field: ElementFilterField) {
		const filter = createDefaultFilter(field);
		onChange([...filters, filter]);
		setJustAddedId(filter.id);
	}

	function handleChange(updated: ElementFilter) {
		onChange(filters.map(f => (f.id === updated.id ? updated : f)));
	}

	function handleRemove(id: string) {
		onChange(filters.filter(f => f.id !== id));
		// The focus was in the removed chip, unless a click has moved it elsewhere.
		requestAnimationFrame(() => {
			if (document.activeElement === document.body)
				addButtonRef.current?.focus();
		});
	}

	return (
		<Group gap="xs" wrap="wrap">
			{leading}
			{filters.map(filter => (
				<FilterChip
					key={filter.id}
					filter={filter}
					sources={sources}
					profiles={profiles}
					defaultOpened={filter.id === justAddedId}
					onChange={handleChange}
					onRemove={() => handleRemove(filter.id)}
				/>
			))}
			<AddFilterMenu buttonRef={addButtonRef} onSelect={handleAdd} />
		</Group>
	);
}
