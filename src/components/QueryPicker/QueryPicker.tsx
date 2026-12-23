import { useState } from "react";
import { ActionIcon, Group } from "@mantine/core";
import { FilterIcon } from "../../config/icons";
import { getSavedSearchFilters } from "../../api/savedSearches/api/savedSearchesApi";
import { ElementFilter } from "../../api/savedSearches/dto/elementFilter";
import { ElementScopeDto } from "../../api/savedSearches/dto/elementScopeDto";
import { SavedSearchResponseDto } from "../../api/savedSearches/dto/savedSearchResponseDto";
import { SearchSortDto } from "../../api/search/dto/searchSortDto";
import AppTooltip from "../AppTooltip/AppTooltip";
import useApi from "../../hooks/useApi";
import { fromSavedSearchFilterDtos } from "../../utils/savedSearchFilterDto";
import {
	knownColumns,
	SearchResultColumn,
} from "../SearchResultsTable/searchResultColumns";
import { savedSearchSort } from "../../utils/searchSort";
import QueryBuilderModal from "./QueryBuilderModal";
import QuerySelect from "./QuerySelect";

/**
 * A query dropdown with a button to set the filters yourself, starting from the current query, a
 * saved search included: the builder can save over it, as the Browser does.
 */
export default function QueryPicker({
	label,
	value,
	onChange,
	savedSearches,
	disabled,
	error,
}: {
	/** The dropdown's accessible name. */
	label: string;
	value: ElementScopeDto | null;
	onChange: (value: ElementScopeDto | null) => void;
	savedSearches: SavedSearchResponseDto[];
	disabled?: boolean;
	error?: string | null;
}) {
	const { callApi, errorMessage: loadError } = useApi();
	const customFilters = value?.type === "custom" ? value.filters : null;
	const savedSearch =
		value?.type === "savedSearch"
			? (savedSearches.find(
					search => search.id === value.savedSearchId,
				) ?? null)
			: null;
	const [queryModal, setQueryModal] = useState({
		opened: false,
		// Bumped on every open so the modal remounts with fresh state.
		key: 0,
		initialFilters: [] as ElementFilter[],
		initialSort: undefined as SearchSortDto | undefined,
		initialColumns: undefined as SearchResultColumn[] | undefined,
		initialSavedSearchId: null as string | null,
	});

	function openQueryModal(
		initialFilters: ElementFilter[],
		saved?: {
			id: string;
			sort: SearchSortDto;
			columns: SearchResultColumn[];
		},
	) {
		setQueryModal(current => ({
			opened: true,
			key: current.key + 1,
			initialFilters,
			initialSort: saved?.sort,
			initialColumns: saved?.columns,
			initialSavedSearchId: saved?.id ?? null,
		}));
	}

	function handleOpen() {
		if (!savedSearch) {
			openQueryModal(customFilters ?? []);
			return;
		}
		void callApi(() => getSavedSearchFilters(savedSearch.id)).then(dtos => {
			if (dtos) {
				openQueryModal(fromSavedSearchFilterDtos(dtos), {
					id: savedSearch.id,
					sort: savedSearchSort(savedSearch),
					columns: knownColumns(savedSearch.columns),
				});
			}
		});
	}

	return (
		<>
			<Group gap="xs" wrap="nowrap" align="flex-start">
				<QuerySelect
					aria-label={label}
					value={value}
					onChange={onChange}
					savedSearches={savedSearches}
					disabled={disabled}
					error={error ?? loadError}
					flex={1}
					miw={0}
				/>
				<AppTooltip label="Set filters">
					<ActionIcon
						size="input-sm"
						variant="default"
						aria-label="Set filters"
						disabled={disabled}
						onClick={handleOpen}>
						<FilterIcon size={16} />
					</ActionIcon>
				</AppTooltip>
			</Group>
			<QueryBuilderModal
				key={queryModal.key}
				opened={queryModal.opened}
				initialFilters={queryModal.initialFilters}
				initialSort={queryModal.initialSort}
				initialColumns={queryModal.initialColumns}
				initialSavedSearchId={queryModal.initialSavedSearchId}
				onClose={() =>
					setQueryModal(current => ({ ...current, opened: false }))
				}
				onUse={onChange}
			/>
		</>
	);
}
