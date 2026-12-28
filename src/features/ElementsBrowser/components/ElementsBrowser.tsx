import {
	useEffect,
	useEffectEvent,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { Alert, Container, Stack, VisuallyHidden } from "@mantine/core";
import { useWindowEvent } from "@mantine/hooks";
import { ElementFilter } from "../../../api/savedQueries/dto/elementFilter";
import { useSavedQueryList } from "../../../hooks/useSavedQueryList";
import { useFilterOptions } from "../../../hooks/useFilterOptions";
import { useElementSearch } from "../../../hooks/useElementSearch";
import useAppDispatch from "../../../hooks/useAppDispatch";
import useAppSelector from "../../../hooks/useAppSelector";
import { elementKey } from "../../../utils/elementKey";
import { resultCountText } from "../../../utils/resultCountLabel";
import { useHeaderSecondaryText } from "../../../hooks/useHeaderSecondaryText";
import { queryScope } from "../../../utils/queryScope";
import ElementFilters from "../../../components/ElementFilters/ElementFilters";
import SavedQuerySelector from "../../../components/SavedQuerySelector/SavedQuerySelector";
import SearchResultsPanel from "../../../components/SearchResultsTable/SearchResultsPanel";
import ResultsLoader from "../../../components/SearchResultsTable/ResultsLoader";
import SearchResultsTable from "../../../components/SearchResultsTable/SearchResultsTable";
import {
	browserColumnsChanged,
	browserFiltersChanged,
	browserNarrowColumnPicked,
	browserResultsLeft,
	browserRowsLeft,
	browserSavedQueryLoaded,
	browserSelectionChanged,
	browserSortChanged,
} from "../../../stores/elementsBrowser/elementsBrowserReducer";
import { selectElementsBrowser } from "../../../stores/elementsBrowser/elementsBrowserSelectors";
import { saveBrowserSearch } from "../../../stores/elementsBrowser/elementsBrowserStorage";
import { PRIORITY_CHANGED } from "../../../types/events/priorityChangedEvent";
import { useChromeSpace } from "../../../hooks/useChromeSpace";
import { SearchResultColumn } from "../../../components/SearchResultsTable/searchResultColumns";
import { useNarrowTable } from "../../../components/SearchResultsTable/useNarrowTable";
import { useTableFillsPage } from "../hooks/useTableFillsPage";
import { useSelectionHotkeys } from "../hooks/useSelectionHotkeys";
import { useElementChangesRefresh } from "../hooks/useElementChangesRefresh";
import { useBrowserScroll } from "../hooks/useBrowserScroll";
import StudyResultsMenuItem from "./StudyResultsMenuItem";
import BulkActionsBar from "./BulkActions/BulkActionsBar";
import ResultsContextMenu from "./BulkActions/ResultsContextMenu";
import ColumnsMenu from "../../../components/SearchResultsTable/ColumnsMenu";

/** In a short window, where the page scrolls too: the table's horizontal scrollbar still fits in view. */
const RESULTS_MAX_HEIGHT = "60dvh";

/** Reviews outlive their elements, so a day picked in the home page's heatmap can have none left. */
const DELETED_NOT_LISTED =
	"No elements match the current filters. Deleted ones aren't listed.";

export default function ElementsBrowser() {
	const dispatch = useAppDispatch();
	const {
		filters,
		sort,
		columns,
		narrowColumnPick,
		loadedSavedQueryId: storedSavedQueryId,
		selectedIds: storedSelectedIds,
		results: leftResults,
		rowMeasurements,
		resets,
	} = useAppSelector(selectElementsBrowser);
	const [initialResets] = useState(resets);
	const [loadedFilters, setLoadedFilters] = useState<ElementFilter[] | null>(
		null,
	);

	const {
		sources,
		profiles,
		errorMessage: optionsError,
	} = useFilterOptions();
	const {
		savedQueries,
		setSavedQueries,
		loaded: savedQueriesLoaded,
	} = useSavedQueryList();
	// One deleted meanwhile, maybe on another device, leaves its filters as an untitled query.
	const loadedSavedQueryId =
		savedQueriesLoaded &&
		!savedQueries.some(query => query.id === storedSavedQueryId)
			? null
			: storedSavedQueryId;
	const {
		results,
		shownColumns,
		loaded,
		slow,
		errorMessage,
		rerun: runSearch,
	} = useElementSearch(filters, sort, columns, {
		initialResults: leftResults,
	});
	const keepResults = useEffectEvent(() => {
		if (loaded)
			dispatch(
				browserResultsLeft({ resets: initialResets, value: results }),
			);
	});
	useLayoutEffect(() => () => keepResults(), []);
	useHeaderSecondaryText(
		loaded ? { ...resultCountText(results.length), loading: slow } : {},
	);
	const [tableScroller, setTableScroller] = useState<HTMLElement | null>(
		null,
	);
	useBrowserScroll(loaded, tableScroller);
	const fillsPage = useTableFillsPage();
	const chromeSpace = useChromeSpace();
	// Exactly what the main content leaves, so only the table scrolls.
	const pageHeight = `calc(100dvh - ${chromeSpace.header} - ${chromeSpace.footer} - 2 * var(--app-shell-padding))`;
	useWindowEvent(PRIORITY_CHANGED, () => void runSearch());
	useElementChangesRefresh(() => void runSearch());

	useEffect(() => {
		saveBrowserSearch({ filters, sort, columns, loadedSavedQueryId });
	}, [filters, sort, columns, loadedSavedQueryId]);

	function updateFilters(next: ElementFilter[]) {
		dispatch(browserFiltersChanged(next));
	}

	function updateColumns(next: SearchResultColumn[]) {
		dispatch(browserColumnsChanged(next));
	}

	function loadSavedQuery(id: string | null) {
		dispatch(browserSavedQueryLoaded(id));
	}

	function clearSelection() {
		dispatch(browserSelectionChanged([]));
	}

	// Rows that no longer match (edited, deleted or synced away meanwhile) drop out of the selection.
	const resultKeys = new Set(results.map(elementKey));
	const selectedIds = storedSelectedIds.filter(id =>
		resultKeys.has(elementKey(id)),
	);
	// Really deselected, or they'd come back ticked on matching again.
	const forgetDroppedRows = useEffectEvent(() => {
		if (loaded && selectedIds.length < storedSelectedIds.length)
			dispatch(browserSelectionChanged(selectedIds));
	});
	useEffect(() => forgetDroppedRows(), [loaded, results]);
	const selectedKeys = new Set(selectedIds.map(elementKey));
	const selectedResults = results.filter(r =>
		selectedKeys.has(elementKey(r)),
	);
	const browserRef = useRef<HTMLDivElement>(null);
	useSelectionHotkeys(browserRef, {
		hasSelection: selectedIds.length > 0,
		onClear: clearSelection,
		onSelectAll: () =>
			dispatch(
				browserSelectionChanged(
					results.map(({ type, id }) => ({ type, id })),
				),
			),
	});
	const profileNames = new Map(profiles.map(({ id, name }) => [id, name]));
	const sourceTitles = new Map(sources.map(({ id, title }) => [id, title]));
	const { narrowLayout, detailsSheet } = useNarrowTable({
		columns: shownColumns,
		sort,
		pick: narrowColumnPick,
		onPick: next => dispatch(browserNarrowColumnPicked(next)),
		profileNames,
		sourceTitles,
	});

	return (
		// Wide whatever the line width setting, which is for reading: the columns need the room.
		<Container
			ref={browserRef}
			size="lg"
			px={0}
			py={fillsPage ? 0 : "lg"}
			h={fillsPage ? pageHeight : undefined}>
			{/* The app header already shows it; this is for screen readers. */}
			<VisuallyHidden component="h2">Browser</VisuallyHidden>
			<Stack gap="sm" mah="100%">
				{optionsError && (
					<Alert color="red" title="Couldn't load the filter options">
						{optionsError}
					</Alert>
				)}
				{errorMessage && (
					<Alert color="red" title="Search failed">
						{errorMessage}
					</Alert>
				)}
				<SearchResultsPanel
					query={
						<SavedQuerySelector
							filters={filters}
							onFiltersChange={updateFilters}
							sort={sort}
							onSortChange={next =>
								dispatch(browserSortChanged(next))
							}
							columns={columns}
							onColumnsChange={updateColumns}
							loadedSavedQueryId={loadedSavedQueryId}
							onLoadedSavedQueryIdChange={loadSavedQuery}
							loadedFilters={loadedFilters}
							onLoadedFiltersChange={setLoadedFilters}
							savedQueries={savedQueries}
							onSavedQueriesChange={setSavedQueries}
							queryActions={
								<StudyResultsMenuItem
									scope={queryScope(
										filters,
										loadedSavedQueryId,
										loadedFilters,
									)}
									hasResults={results.length > 0}
								/>
							}
						/>
					}
					filters={
						<ElementFilters
							filters={filters}
							onChange={updateFilters}
							sources={sources}
							profiles={profiles}
						/>
					}
					actions={
						<BulkActionsBar
							resultCount={results.length}
							selectedResults={selectedResults}
							profiles={profiles}
							sources={sources}
							onClearSelection={clearSelection}
							onActionComplete={() => void runSearch()}
						/>
					}
					columnsMenu={
						<ColumnsMenu
							columns={columns}
							onChange={updateColumns}
						/>
					}>
					{narrow => (
						<>
							{!loaded && slow && <ResultsLoader />}
							{loaded && (
								<ResultsContextMenu
									results={results}
									selectedResults={selectedResults}
									profiles={profiles}
									sources={sources}
									onClearSelection={clearSelection}
									onActionComplete={() => void runSearch()}>
									<SearchResultsTable
										results={results}
										emptyMessage={
											filters.some(
												({ field }) =>
													field === "reviewedDate",
											)
												? DELETED_NOT_LISTED
												: undefined
										}
										sort={sort}
										onSortChange={next =>
											dispatch(browserSortChanged(next))
										}
										columns={shownColumns}
										narrow={
											narrow ? narrowLayout : undefined
										}
										maxHeight={
											fillsPage
												? undefined
												: RESULTS_MAX_HEIGHT
										}
										viewportRef={setTableScroller}
										profileNames={profileNames}
										sourceTitles={sourceTitles}
										initialMeasurements={rowMeasurements}
										onRowsUnmount={measurements =>
											dispatch(
												browserRowsLeft({
													resets: initialResets,
													value: measurements,
												}),
											)
										}
										selection={{
											selectedIds,
											onSelectionChange: ids =>
												dispatch(
													browserSelectionChanged(
														ids,
													),
												),
										}}
									/>
								</ResultsContextMenu>
							)}
						</>
					)}
				</SearchResultsPanel>
				{detailsSheet}
			</Stack>
		</Container>
	);
}
