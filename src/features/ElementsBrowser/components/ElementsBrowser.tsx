import {
	useEffect,
	useEffectEvent,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { Alert, Container, Stack, VisuallyHidden } from "@mantine/core";
import { useWindowEvent } from "@mantine/hooks";
import { ElementFilter } from "../../../api/savedSearches/dto/elementFilter";
import { useSavedSearchList } from "../../../hooks/useSavedSearchList";
import { useFilterOptions } from "../../../hooks/useFilterOptions";
import { useElementSearch } from "../../../hooks/useElementSearch";
import useAppDispatch from "../../../hooks/useAppDispatch";
import useAppSelector from "../../../hooks/useAppSelector";
import { elementKey } from "../../../utils/elementKey";
import ElementFilters from "../../../components/ElementFilters/ElementFilters";
import SavedSearchSelector from "../../../components/SavedSearchSelector/SavedSearchSelector";
import SearchResultsPanel from "../../../components/SearchResultsTable/SearchResultsPanel";
import SearchResultsTable from "../../../components/SearchResultsTable/SearchResultsTable";
import {
	browserColumnsChanged,
	browserFiltersChanged,
	browserResultsLeft,
	browserRowsLeft,
	browserSavedSearchLoaded,
	browserSelectionChanged,
	browserSortChanged,
} from "../../../stores/elementsBrowser/elementsBrowserReducer";
import { selectElementsBrowser } from "../../../stores/elementsBrowser/elementsBrowserSelectors";
import { saveBrowserSearch } from "../../../stores/elementsBrowser/elementsBrowserStorage";
import { PRIORITY_CHANGED } from "../../../types/events/priorityChangedEvent";
import { useChromeSpace } from "../../../hooks/useChromeSpace";
import { SearchResultColumn } from "../../../components/SearchResultsTable/searchResultColumns";
import { useTableFillsPage } from "../hooks/useTableFillsPage";
import { useClearSelectionHotkey } from "../hooks/useClearSelectionHotkey";
import { useBrowserScroll } from "../hooks/useBrowserScroll";
import BulkActionsBar from "./BulkActions/BulkActionsBar";
import ResultsContextMenu from "./BulkActions/ResultsContextMenu";
import ColumnsMenu from "../../../components/SearchResultsTable/ColumnsMenu";

/** On a small screen, where the page scrolls too: the table's horizontal scrollbar still fits in view. */
const RESULTS_MAX_HEIGHT = "60dvh";

export default function ElementsBrowser() {
	const dispatch = useAppDispatch();
	const {
		filters,
		sort,
		columns,
		loadedSavedSearchId: storedSavedSearchId,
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
		savedSearches,
		setSavedSearches,
		loaded: savedSearchesLoaded,
	} = useSavedSearchList();
	// One deleted meanwhile, maybe on another device, leaves its filters as an untitled search.
	const loadedSavedSearchId =
		savedSearchesLoaded &&
		!savedSearches.some(search => search.id === storedSavedSearchId)
			? null
			: storedSavedSearchId;
	const {
		results,
		loaded,
		slow,
		errorMessage,
		rerun: runSearch,
	} = useElementSearch(filters, sort, {
		includeStudyProfile: columns.includes("studyProfile"),
		initialResults: leftResults,
	});
	const keepResults = useEffectEvent(() => {
		if (loaded)
			dispatch(
				browserResultsLeft({ resets: initialResets, value: results }),
			);
	});
	useLayoutEffect(() => () => keepResults(), []);
	const [tableScroller, setTableScroller] = useState<HTMLElement | null>(
		null,
	);
	useBrowserScroll(loaded, tableScroller);
	const fillsPage = useTableFillsPage();
	const chromeSpace = useChromeSpace();
	// Exactly what the main content leaves, so only the table scrolls.
	const pageHeight = `calc(100dvh - ${chromeSpace.header} - ${chromeSpace.footer} - 2 * var(--app-shell-padding))`;
	useWindowEvent(PRIORITY_CHANGED, () => void runSearch());

	useEffect(() => {
		saveBrowserSearch({ filters, sort, columns, loadedSavedSearchId });
	}, [filters, sort, columns, loadedSavedSearchId]);

	function updateFilters(next: ElementFilter[]) {
		dispatch(browserFiltersChanged(next));
	}

	function updateColumns(next: SearchResultColumn[]) {
		dispatch(browserColumnsChanged(next));
	}

	function loadSavedSearch(id: string | null) {
		dispatch(browserSavedSearchLoaded(id));
	}

	function clearSelection() {
		dispatch(browserSelectionChanged([]));
	}

	// Rows that no longer match (edited, deleted or synced away meanwhile) drop out of the selection.
	const resultKeys = new Set(results.map(elementKey));
	const selectedIds = storedSelectedIds.filter(id =>
		resultKeys.has(elementKey(id)),
	);
	const selectedKeys = new Set(selectedIds.map(elementKey));
	const selectedResults = results.filter(r =>
		selectedKeys.has(elementKey(r)),
	);
	const browserRef = useRef<HTMLDivElement>(null);
	useClearSelectionHotkey(browserRef, selectedIds.length > 0, clearSelection);
	const profileNames = new Map(profiles.map(({ id, name }) => [id, name]));
	const sourceTitles = new Map(sources.map(({ id, title }) => [id, title]));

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
					filters={
						<ElementFilters
							leading={
								<SavedSearchSelector
									filters={filters}
									onFiltersChange={updateFilters}
									sort={sort}
									onSortChange={next =>
										dispatch(browserSortChanged(next))
									}
									columns={columns}
									onColumnsChange={updateColumns}
									loadedSavedSearchId={loadedSavedSearchId}
									onLoadedSavedSearchIdChange={
										loadSavedSearch
									}
									loadedFilters={loadedFilters}
									onLoadedFiltersChange={setLoadedFilters}
									savedSearches={savedSearches}
									onSavedSearchesChange={setSavedSearches}
								/>
							}
							filters={filters}
							onChange={updateFilters}
							sources={sources}
							profiles={profiles}
						/>
					}
					actions={
						<>
							<BulkActionsBar
								selectedResults={selectedResults}
								resultCount={results.length}
								searching={slow}
								profiles={profiles}
								sources={sources}
								onClearSelection={clearSelection}
								onActionComplete={() => void runSearch()}
							/>
							<ColumnsMenu
								columns={columns}
								onChange={updateColumns}
							/>
						</>
					}>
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
								sort={sort}
								onSortChange={next =>
									dispatch(browserSortChanged(next))
								}
								columns={columns}
								maxHeight={
									fillsPage ? undefined : RESULTS_MAX_HEIGHT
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
										dispatch(browserSelectionChanged(ids)),
								}}
							/>
						</ResultsContextMenu>
					)}
				</SearchResultsPanel>
			</Stack>
		</Container>
	);
}
