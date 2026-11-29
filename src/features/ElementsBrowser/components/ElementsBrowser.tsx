import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { Alert, Container, Paper, Stack } from "@mantine/core";
import PageTitle from "../../../components/PageTitle/PageTitle";
import { BrowserIcon } from "../../../config/icons";
import { ElementFilter } from "../../../api/savedSearches/dto/elementFilter";
import { ElementsBrowserLocationState } from "../../../types/elements/elementsBrowserLocationState";
import { useSavedSearchList } from "../../../hooks/useSavedSearchList";
import { useFilterOptions } from "../../../hooks/useFilterOptions";
import { useElementSearch } from "../../../hooks/useElementSearch";
import { ElementId } from "../../../types/elements/elementId";
import { elementKey } from "../../../utils/elementKey";
import { DEFAULT_SEARCH_SORT } from "../../../utils/searchSort";
import { SearchSortDto } from "../../../api/search/dto/searchSortDto";
import ElementFilters from "../../../components/ElementFilters/ElementFilters";
import SavedSearchSelector from "../../../components/SavedSearchSelector/SavedSearchSelector";
import SearchResultsTable from "../../../components/SearchResultsTable/SearchResultsTable";
import { useLineWidthContainerProps } from "../../../hooks/useLineWidthContainerProps";
import BulkActionsBar from "./BulkActions/BulkActionsBar";

export default function ElementsBrowser() {
	const location = useLocation();
	const navigate = useNavigate();
	// Follows the line width, but a table of six columns needs Medium's room even on Narrow.
	const lineWidthSize = useLineWidthContainerProps().size;
	const containerSize = lineWidthSize === "sm" ? "md" : lineWidthSize;
	const locationState = location.state as ElementsBrowserLocationState | null;

	const [filters, setFilters] = useState<ElementFilter[]>(
		locationState?.elementsBrowser?.filters ?? [],
	);
	const [loadedSavedSearchId, setLoadedSavedSearchId] = useState<
		string | null
	>(locationState?.elementsBrowser?.loadedSavedSearchId ?? null);
	const [loadedFilters, setLoadedFilters] = useState<ElementFilter[] | null>(
		null,
	);

	const {
		sources,
		profiles,
		errorMessage: optionsError,
	} = useFilterOptions();
	const { savedSearches, setSavedSearches } = useSavedSearchList();
	const [sort, setSort] = useState<SearchSortDto>(
		locationState?.elementsBrowser?.sort ?? DEFAULT_SEARCH_SORT,
	);
	const [selectedIds, setSelectedIds] = useState<ElementId[]>(
		locationState?.elementsBrowser?.selectedIds ?? [],
	);
	const {
		results,
		errorMessage,
		rerun: runSearch,
	} = useElementSearch(filters, sort);

	function updateFilters(next: ElementFilter[]) {
		setFilters(next);
		setSelectedIds([]);
	}

	useEffect(() => {
		void navigate(location.pathname, {
			replace: true,
			state: {
				elementsBrowser: {
					filters,
					loadedSavedSearchId,
					selectedIds,
					sort,
				},
			},
		});
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [filters, loadedSavedSearchId, selectedIds, sort]);

	const selectedKeys = new Set(selectedIds.map(elementKey));
	const selectedResults = results.filter(r =>
		selectedKeys.has(elementKey(r)),
	);

	return (
		<Container size={containerSize} py="lg">
			<Paper withBorder p="md">
				<Stack gap="sm">
					<PageTitle
						icon={<BrowserIcon />}
						title="Browser"
						description="Search and filter every element in your collection. Save the queries you use often, and select results to act on them in bulk."
					/>
					<SavedSearchSelector
						filters={filters}
						onFiltersChange={updateFilters}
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
						onChange={updateFilters}
						sources={sources}
						profiles={profiles}
					/>
					{optionsError && (
						<Alert
							color="red"
							title="Couldn't load the filter options">
							{optionsError}
						</Alert>
					)}
					{errorMessage && (
						<Alert color="red" title="Search failed">
							{errorMessage}
						</Alert>
					)}
					<BulkActionsBar
						selectedIds={selectedIds}
						selectedResults={selectedResults}
						resultCount={results.length}
						profiles={profiles}
						sources={sources}
						onClearSelection={() => setSelectedIds([])}
						onActionComplete={() => void runSearch()}
					/>
					<SearchResultsTable
						results={results}
						sort={sort}
						onSortChange={setSort}
						selection={{
							selectedIds,
							onSelectionChange: setSelectedIds,
						}}
					/>
				</Stack>
			</Paper>
		</Container>
	);
}
