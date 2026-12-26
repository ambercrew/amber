import { Ref, useEffect, useState } from "react";
import {
	Button,
	Combobox,
	Group,
	ScrollArea,
	useCombobox,
} from "@mantine/core";
import { AddIcon } from "../../config/icons";
import { ElementFilterField } from "../../api/savedQueries/dto/elementFilter";
import { useIsCoarsePointer } from "../../hooks/useIsCoarsePointer";
import { THIN_SCROLLBAR_SIZE } from "../../theme";
import { filterFieldGroups } from "./utils/filterFieldMeta";

// Roomier than the content needs, but never wider than the screen.
const MENU_WIDTH = "min(15rem, calc(100vw - 2rem))";
/** Leaves room for the search box above it, in a short window too. */
const LIST_MAX_HEIGHT = "min(22rem, 50dvh)";

/** As tall as the filter chips it sits beside (Mantine's `lg` Pill), like an empty one. */
const CHIP_HEIGHT = "1.75rem";
/** Darker than a button's usual border, which is too faint dashed. */
const BORDER_COLOR =
	"light-dark(var(--mantine-color-gray-5), var(--mantine-color-dark-2))";

function matchingGroups(search: string) {
	const query = search.trim().toLowerCase();
	return filterFieldGroups
		.map(group => ({
			...group,
			fields: group.fields.filter(meta =>
				meta.label.toLowerCase().includes(query),
			),
		}))
		.filter(group => group.fields.length > 0);
}

export default function AddFilterMenu({
	onSelect,
	buttonRef,
}: {
	onSelect: (field: ElementFilterField) => void;
	buttonRef?: Ref<HTMLButtonElement>;
}) {
	const [search, setSearch] = useState("");
	const coarsePointer = useIsCoarsePointer();
	const combobox = useCombobox({
		onDropdownOpen: () => {
			// On touch, the on-screen keyboard would cover the list.
			if (!coarsePointer) combobox.focusSearchInput();
		},
		onDropdownClose: () => {
			combobox.resetSelectedOption();
			setSearch("");
		},
	});
	const { selectFirstOption, resetSelectedOption } = combobox;
	const groups = matchingGroups(search);

	// Once the matches are rendered, so Enter picks the first one.
	useEffect(() => {
		if (search.trim()) selectFirstOption();
		else resetSelectedOption();
	}, [search, selectFirstOption, resetSelectedOption]);

	return (
		<Combobox
			store={combobox}
			position="bottom-start"
			shadow="md"
			width={MENU_WIDTH}
			// Only when nothing else took it, as the new filter's editor does.
			returnFocus
			onOptionSubmit={field => {
				combobox.closeDropdown();
				onSelect(field as ElementFilterField);
			}}>
			{/* Its own attributes would make the button a combobox, which the search box is. */}
			<Combobox.Target targetType="button" withAriaAttributes={false}>
				<Button
					ref={buttonRef}
					variant="default"
					size="xs"
					radius="xl"
					leftSection={<AddIcon size={14} />}
					h={CHIP_HEIGHT}
					fw="normal"
					c="dimmed"
					style={{ borderStyle: "dashed", borderColor: BORDER_COLOR }}
					aria-haspopup="listbox"
					aria-expanded={combobox.dropdownOpened}
					onClick={() => combobox.toggleDropdown()}>
					Filter
				</Button>
			</Combobox.Target>
			<Combobox.Dropdown>
				<Combobox.Search
					aria-label="Search filters"
					placeholder="Search filters"
					value={search}
					onChange={event => setSearch(event.currentTarget.value)}
				/>
				<Combobox.Options aria-label="Filters">
					<ScrollArea.Autosize
						mah={LIST_MAX_HEIGHT}
						type="auto"
						scrollbarSize={THIN_SCROLLBAR_SIZE}>
						{groups.map(group => (
							<Combobox.Group
								key={group.label}
								label={group.label}>
								{group.fields.map(meta => (
									<Combobox.Option
										key={meta.field}
										value={meta.field}>
										<Group gap="xs" wrap="nowrap">
											{meta.icon(16)}
											{meta.label}
										</Group>
									</Combobox.Option>
								))}
							</Combobox.Group>
						))}
						{groups.length === 0 && (
							<Combobox.Empty>No filters found</Combobox.Empty>
						)}
					</ScrollArea.Autosize>
				</Combobox.Options>
			</Combobox.Dropdown>
		</Combobox>
	);
}
