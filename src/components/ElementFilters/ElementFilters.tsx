import { useRef, useState } from "react";
import { Group, Scroller } from "@mantine/core";
import {
	ElementFilter,
	ElementFilterField,
} from "../../api/savedQueries/dto/elementFilter";
import { BibliographicalSourceResponseDto } from "../../api/bibliographicalSources/dto/bibliographicalSourceDto";
import { StudyProfileDto } from "../../api/study/dto/studyProfileDto";
import { createDefaultFilter } from "./utils/createDefaultFilter";
import { COMPACT_SPACING } from "../FloatingMenuBar/floatingMenuBarItems";
import FilterChip from "./FilterChip";
import AddFilterMenu from "./AddFilterMenu";

/** Of the arrows at the ends of the chips when there are more, which scrolling to a chip clears. */
const ARROW_SIZE = "2rem";

/** A menu to add a filter and the editable filter chips, on one line that scrolls sideways. */
export default function ElementFilters({
	filters,
	onChange,
	sources,
	profiles,
}: {
	filters: ElementFilter[];
	onChange: (filters: ElementFilter[]) => void;
	sources: BibliographicalSourceResponseDto[];
	profiles: StudyProfileDto[];
}) {
	const [justAddedId, setJustAddedId] = useState<string | null>(null);

	const addButtonRef = useRef<HTMLButtonElement>(null);

	/** For when what had the focus is gone, unless a click has moved it elsewhere. */
	function focusAddButton() {
		requestAnimationFrame(() => {
			if (document.activeElement === document.body)
				addButtonRef.current?.focus();
		});
	}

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
		focusAddButton();
	}

	/** Ready for the next filter, not back on this one as after editing it later. */
	function handleAdded() {
		setJustAddedId(null);
		focusAddButton();
	}

	return (
		<Group gap={COMPACT_SPACING} wrap="nowrap">
			{/* First, so it stays put and in view however many filters there are. */}
			<AddFilterMenu buttonRef={addButtonRef} onSelect={handleAdd} />
			{filters.length > 0 && (
				<Scroller
					flex={1}
					miw={0}
					// Dragging in an open editor, a React child of its chip, would drag the chips too.
					draggable={false}
					controlSize={ARROW_SIZE}
					// Padded so the chips' focus outline isn't cut off, and taken back around it.
					styles={{
						root: { margin: `calc(-1 * ${COMPACT_SPACING})` },
						container: { scrollPaddingInline: ARROW_SIZE },
						content: { padding: COMPACT_SPACING },
					}}>
					<Group gap={COMPACT_SPACING} wrap="nowrap">
						{filters.map(filter => (
							<FilterChip
								key={filter.id}
								filter={filter}
								sources={sources}
								profiles={profiles}
								defaultOpened={filter.id === justAddedId}
								onChange={handleChange}
								onAdded={handleAdded}
								onRemove={() => handleRemove(filter.id)}
							/>
						))}
					</Group>
				</Scroller>
			)}
		</Group>
	);
}
