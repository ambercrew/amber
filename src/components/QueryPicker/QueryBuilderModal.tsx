import { useState } from "react";
import { Alert, Button, Group, Stack } from "@mantine/core";
import AppModal from "../AppModal/AppModal";
import ModalActions from "../AppModal/ModalActions";
import { COMPACT_SPACING } from "../FloatingMenuBar/floatingMenuBarItems";
import ElementFilters from "../ElementFilters/ElementFilters";
import SavedQuerySelector from "../SavedQuerySelector/SavedQuerySelector";
import SearchResultsPanel from "../SearchResultsTable/SearchResultsPanel";
import SearchResultsTable from "../SearchResultsTable/SearchResultsTable";
import SecondaryText from "../SecondaryText/SecondaryText";
import { resultCountText } from "../../utils/resultCountLabel";
import ResultsLoader from "../SearchResultsTable/ResultsLoader";
import ColumnsMenu from "../SearchResultsTable/ColumnsMenu";
import { SearchResultColumn } from "../SearchResultsTable/searchResultColumns";
import {
	NarrowColumnPick,
	useNarrowTable,
} from "../SearchResultsTable/useNarrowTable";
import useAppSelector from "../../hooks/useAppSelector";
import { selectElementsBrowser } from "../../stores/elementsBrowser/elementsBrowserSelectors";
import { SearchSortDto } from "../../api/search/dto/searchSortDto";
import { ElementFilter } from "../../api/savedQueries/dto/elementFilter";
import { ElementScopeDto } from "../../api/savedQueries/dto/elementScopeDto";
import { useElementSearch } from "../../hooks/useElementSearch";
import { useFilterOptions } from "../../hooks/useFilterOptions";
import { useSavedQueryList } from "../../hooks/useSavedQueryList";
import { isLoadedQueryEdited } from "../../utils/isSavedQueryEdited";
import { queryScope, withQuerySort } from "../../utils/queryScope";
import { DEFAULT_SEARCH_SORT, savedQuerySort } from "../../utils/searchSort";
import { useRecentCustomQueries } from "./useRecentCustomQueries";
import { QueryView } from "./useUsedQueryView";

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
	defaultSort,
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
	/** What a new query is sorted by, only where the sort counts, so the used query carries it. */
	defaultSort?: SearchSortDto;
	onClose: () => void;
	/** `view` is what the table showed, `null` for a saved query's own. */
	onUse: (scope: ElementScopeDto | null, view: QueryView | null) => void;
}) {
	const { remember } = useRecentCustomQueries();
	const [filters, setFilters] = useState<ElementFilter[]>(initialFilters);
	const [sort, setSort] = useState<SearchSortDto>(
		initialSort ?? defaultSort ?? DEFAULT_SEARCH_SORT,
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
	const [narrowColumnPick, setNarrowColumnPick] =
		useState<NarrowColumnPick | null>(null);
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
	const { narrowLayout, detailsSheet } = useNarrowTable({
		columns: shownColumns,
		sort,
		pick: narrowColumnPick,
		onPick: setNarrowColumnPick,
		profileNames,
		sourceTitles,
	});

	function handleUse() {
		const unsorted = queryScope(filters, loadedSavedQueryId, loadedFilters);
		const loadedSavedQuery = savedQueries.find(
			query => query.id === loadedSavedQueryId,
		);
		const scope = defaultSort
			? withQuerySort(
					unsorted,
					filters,
					sort,
					// Until the list loads, it's the one the builder opened on.
					loadedSavedQuery
						? savedQuerySort(loadedSavedQuery)
						: (initialSort ?? DEFAULT_SEARCH_SORT),
					defaultSort,
				)
			: unsorted;
		if (scope?.type === "custom")
			remember(scope, defaultSort !== undefined);
		const showsSavedView =
			loadedSavedQueryId !== null &&
			!isLoadedQueryEdited(
				filters,
				sort,
				columns,
				loadedFilters,
				loadedSavedQuery ?? null,
			);
		onUse(scope, showsSavedView ? null : { sort, columns });
		onClose();
	}

	return (
		<AppModal
			opened={opened}
			onClose={onClose}
			title={
				<Group component="span" gap={COMPACT_SPACING} wrap="nowrap">
					Query
					{loaded && (
						<SecondaryText
							{...resultCountText(results.length)}
							loading={slow}
						/>
					)}
				</Group>
			}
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
					query={
						<SavedQuerySelector
							filters={filters}
							onFiltersChange={setFilters}
							sort={sort}
							onSortChange={setSort}
							defaultSort={defaultSort}
							columns={columns}
							onColumnsChange={setColumns}
							loadedSavedQueryId={loadedSavedQueryId}
							onLoadedSavedQueryIdChange={setLoadedSavedQueryId}
							loadedFilters={loadedFilters}
							onLoadedFiltersChange={setLoadedFilters}
							savedQueries={savedQueries}
							onSavedQueriesChange={setSavedQueries}
						/>
					}
					filters={
						<ElementFilters
							filters={filters}
							onChange={setFilters}
							sources={sources}
							profiles={profiles}
						/>
					}
					columnsMenu={
						<ColumnsMenu columns={columns} onChange={setColumns} />
					}>
					{narrow => (
						<>
							{!loaded && slow && <ResultsLoader />}
							{loaded && (
								<SearchResultsTable
									results={results}
									sort={sort}
									onSortChange={setSort}
									columns={shownColumns}
									narrow={narrow ? narrowLayout : undefined}
									profileNames={profileNames}
									sourceTitles={sourceTitles}
								/>
							)}
						</>
					)}
				</SearchResultsPanel>
				{detailsSheet}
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
