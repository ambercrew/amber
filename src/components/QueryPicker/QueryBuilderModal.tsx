import { useState } from "react";
import { Alert, Button, Stack } from "@mantine/core";
import AppModal from "../AppModal/AppModal";
import ModalActions from "../AppModal/ModalActions";
import ElementFilters from "../ElementFilters/ElementFilters";
import SavedQuerySelector from "../SavedQuerySelector/SavedQuerySelector";
import SearchResultsPanel from "../SearchResultsTable/SearchResultsPanel";
import SearchResultsTable from "../SearchResultsTable/SearchResultsTable";
import ResultCount from "../SearchResultsTable/ResultCount";
import ColumnsMenu from "../SearchResultsTable/ColumnsMenu";
import { SearchResultColumn } from "../SearchResultsTable/searchResultColumns";
import useAppSelector from "../../hooks/useAppSelector";
import { selectElementsBrowser } from "../../stores/elementsBrowser/elementsBrowserSelectors";
import { SearchSortDto } from "../../api/search/dto/searchSortDto";
import { ElementFilter } from "../../api/savedQueries/dto/elementFilter";
import { ElementScopeDto } from "../../api/savedQueries/dto/elementScopeDto";
import { useElementSearch } from "../../hooks/useElementSearch";
import { useFilterOptions } from "../../hooks/useFilterOptions";
import { useSavedQueryList } from "../../hooks/useSavedQueryList";
import { isSavedQueryEdited } from "../../utils/isSavedQueryEdited";
import { DEFAULT_SEARCH_SORT } from "../../utils/searchSort";
import { resultCountLabel } from "../../utils/resultCountLabel";
import { useRecentCustomQueries } from "./useRecentCustomQueries";

/** In a window too short for this and the rest, the modal scrolls. */
const RESULTS_MIN_HEIGHT = "16rem";

/**
 * Builds a query (to scope studying or searching) with the Browser's filters and saved query
 * controls. Remount it (via `key`) to start from new initial values.
 */
export default function QueryBuilderModal({
	opened,
	initialFilters,
	initialSort,
	initialColumns,
	initialSavedQueryId = null,
	onClose,
	onUse,
}: {
	opened: boolean;
	initialFilters: ElementFilter[];
	initialSort?: SearchSortDto;
	/** Defaults to the Browser's current ones. */
	initialColumns?: SearchResultColumn[];
	/** The saved query `initialFilters` come from, if any. */
	initialSavedQueryId?: string | null;
	onClose: () => void;
	onUse: (scope: ElementScopeDto | null) => void;
}) {
	const { remember } = useRecentCustomQueries();
	const [filters, setFilters] = useState<ElementFilter[]>(initialFilters);
	const [sort, setSort] = useState<SearchSortDto>(
		initialSort ?? DEFAULT_SEARCH_SORT,
	);
	const [loadedSavedQueryId, setLoadedSavedQueryId] =
		useState(initialSavedQueryId);
	const [loadedFilters, setLoadedFilters] = useState<ElementFilter[] | null>(
		initialSavedQueryId ? initialFilters : null,
	);
	const { savedQueries, setSavedQueries } = useSavedQueryList(opened);
	const {
		sources,
		profiles,
		errorMessage: optionsError,
	} = useFilterOptions(opened);
	const browserColumns = useAppSelector(selectElementsBrowser).columns;
	const [columns, setColumns] = useState(initialColumns ?? browserColumns);
	const {
		results,
		shownColumns,
		loaded,
		slow,
		errorMessage: searchError,
	} = useElementSearch(filters, sort, columns, { enabled: opened });
	const profileNames = new Map(profiles.map(({ id, name }) => [id, name]));
	const sourceTitles = new Map(sources.map(({ id, title }) => [id, title]));

	function handleUse() {
		// A saved query with unedited filters is used as itself (sort and columns don't affect a scope).
		if (
			loadedSavedQueryId &&
			loadedFilters &&
			!isSavedQueryEdited(filters, loadedFilters)
		) {
			onUse({ type: "savedQuery", savedQueryId: loadedSavedQueryId });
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
			size="80%"
			fullHeight
			fullScreenOnSmallScreen>
			<Stack gap="sm" flex={1} mih={0}>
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
				<SearchResultsPanel
					flex={1}
					mih={RESULTS_MIN_HEIGHT}
					filters={
						<ElementFilters
							leading={
								<SavedQuerySelector
									filters={filters}
									onFiltersChange={setFilters}
									sort={sort}
									onSortChange={setSort}
									columns={columns}
									onColumnsChange={setColumns}
									loadedSavedQueryId={loadedSavedQueryId}
									onLoadedSavedQueryIdChange={
										setLoadedSavedQueryId
									}
									loadedFilters={loadedFilters}
									onLoadedFiltersChange={setLoadedFilters}
									savedQueries={savedQueries}
									onSavedQueriesChange={setSavedQueries}
								/>
							}
							filters={filters}
							onChange={setFilters}
							sources={sources}
							profiles={profiles}
						/>
					}
					actions={
						<>
							<ResultCount
								label={resultCountLabel(results.length)}
								searching={slow}
							/>
							<ColumnsMenu
								columns={columns}
								onChange={setColumns}
							/>
						</>
					}>
					{loaded && (
						<SearchResultsTable
							results={results}
							sort={sort}
							onSortChange={setSort}
							columns={shownColumns}
							profileNames={profileNames}
							sourceTitles={sourceTitles}
						/>
					)}
				</SearchResultsPanel>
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
