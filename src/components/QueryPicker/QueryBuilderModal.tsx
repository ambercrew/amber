import { useState } from "react";
import { Alert, Button, ScrollArea, Stack, Text } from "@mantine/core";
import AppModal from "../AppModal/AppModal";
import ModalActions from "../AppModal/ModalActions";
import ElementFilters from "../ElementFilters/ElementFilters";
import SavedSearchSelector from "../SavedSearchSelector/SavedSearchSelector";
import SearchResultsTable from "../SearchResultsTable/SearchResultsTable";
import { SearchSortDto } from "../../api/search/dto/searchSortDto";
import { ElementFilter } from "../../api/savedSearches/dto/elementFilter";
import { ElementScopeDto } from "../../api/savedSearches/dto/elementScopeDto";
import { useElementSearch } from "../../hooks/useElementSearch";
import { useFilterOptions } from "../../hooks/useFilterOptions";
import { useSavedSearchList } from "../../hooks/useSavedSearchList";
import { isSavedSearchEdited } from "../../utils/isSavedSearchEdited";
import { DEFAULT_SEARCH_SORT } from "../../utils/searchSort";
import { resultCountLabel } from "../../utils/resultCountLabel";
import { useRecentCustomQueries } from "./useRecentCustomQueries";

/**
 * Builds a query (to scope studying or searching) with the Browser's filters and saved search
 * controls. Remount it (via `key`) to start from new initial values.
 */
export default function QueryBuilderModal({
	opened,
	initialFilters,
	initialSort,
	initialSavedSearchId = null,
	onClose,
	onUse,
}: {
	opened: boolean;
	initialFilters: ElementFilter[];
	initialSort?: SearchSortDto;
	/** The saved search `initialFilters` come from, if any. */
	initialSavedSearchId?: string | null;
	onClose: () => void;
	onUse: (scope: ElementScopeDto | null) => void;
}) {
	const { remember } = useRecentCustomQueries();
	const [filters, setFilters] = useState<ElementFilter[]>(initialFilters);
	const [sort, setSort] = useState<SearchSortDto>(
		initialSort ?? DEFAULT_SEARCH_SORT,
	);
	const [loadedSavedSearchId, setLoadedSavedSearchId] =
		useState(initialSavedSearchId);
	const [loadedFilters, setLoadedFilters] = useState<ElementFilter[] | null>(
		initialSavedSearchId ? initialFilters : null,
	);
	const { savedSearches, setSavedSearches } = useSavedSearchList(opened);
	const {
		sources,
		profiles,
		errorMessage: optionsError,
	} = useFilterOptions(opened);
	const { results, errorMessage: searchError } = useElementSearch(
		filters,
		sort,
		opened,
	);

	function handleUse() {
		// A saved search with unedited filters is used as itself (sort doesn't affect a scope).
		if (
			loadedSavedSearchId &&
			loadedFilters &&
			!isSavedSearchEdited(filters, loadedFilters)
		) {
			onUse({ type: "savedSearch", savedSearchId: loadedSavedSearchId });
		} else {
			remember(filters);
			// A query without filters matches everything.
			onUse(filters.length > 0 ? { type: "custom", filters } : null);
		}
		onClose();
	}

	return (
		<AppModal
			opened={opened}
			onClose={onClose}
			title="Query"
			size="xl"
			fullScreenOnSmallScreen>
			<Stack gap="sm" flex={1}>
				<Text size="sm" c="dimmed">
					Only elements matching every filter are included.
				</Text>
				<SavedSearchSelector
					filters={filters}
					onFiltersChange={setFilters}
					sort={sort}
					onSortChange={setSort}
					loadedSavedSearchId={loadedSavedSearchId}
					onLoadedSavedSearchIdChange={setLoadedSavedSearchId}
					loadedFilters={loadedFilters}
					onLoadedFiltersChange={setLoadedFilters}
					savedSearches={savedSearches}
					onSavedSearchesChange={setSavedSearches}
				/>
				<ElementFilters
					filters={filters}
					onChange={setFilters}
					sources={sources}
					profiles={profiles}
				/>
				{optionsError && (
					<Alert color="red" title="Couldn't load the filter options">
						{optionsError}
					</Alert>
				)}
				{searchError && (
					<Alert color="red" title="Search failed">
						{searchError}
					</Alert>
				)}
				<Text size="sm" c="dimmed" role="status">
					{resultCountLabel(results.length)}
				</Text>
				<ScrollArea.Autosize mah={320}>
					<SearchResultsTable
						results={results}
						sort={sort}
						onSortChange={setSort}
					/>
				</ScrollArea.Autosize>
				<ModalActions>
					<Button variant="default" onClick={onClose}>
						Cancel
					</Button>
					<Button onClick={handleUse}>Use query</Button>
				</ModalActions>
			</Stack>
		</AppModal>
	);
}
