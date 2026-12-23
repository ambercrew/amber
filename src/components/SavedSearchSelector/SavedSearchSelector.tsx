import { useEffect, useState } from "react";
import { Group } from "@mantine/core";
import { ElementFilter } from "../../api/savedSearches/dto/elementFilter";
import { ElementScopeDto } from "../../api/savedSearches/dto/elementScopeDto";
import { SavedSearchResponseDto } from "../../api/savedSearches/dto/savedSearchResponseDto";
import {
	createSavedSearch,
	deleteSavedSearch,
	duplicateSavedSearch,
	getSavedSearchFilters,
	listSavedSearches,
	renameSavedSearch,
	updateSavedSearchFilters,
} from "../../api/savedSearches/api/savedSearchesApi";
import { SearchSortDto } from "../../api/search/dto/searchSortDto";
import { isLoadedSearchEdited } from "../../utils/isSavedSearchEdited";
import {
	DEFAULT_COLUMNS,
	knownColumns,
	SearchResultColumn,
} from "../SearchResultsTable/searchResultColumns";
import { DEFAULT_SEARCH_SORT, savedSearchSort } from "../../utils/searchSort";
import {
	fromSavedSearchFilterDtos,
	toSavedSearchFilterDtos,
} from "../../utils/savedSearchFilterDto";
import QuerySelect from "../QueryPicker/QuerySelect";
import SavedSearchActionsMenu from "./SavedSearchActionsMenu";
import { SAVED_SEARCHES_CHANGED } from "../../types/events/savedSearchesChangedEvent";
import SaveSavedSearchModal from "./SaveSavedSearchModal";
import RenameSavedSearchModal from "./RenameSavedSearchModal";
import DeleteSavedSearchModal from "./DeleteSavedSearchModal";

interface SavedSearchSelectorProps {
	filters: ElementFilter[];
	onFiltersChange: (filters: ElementFilter[]) => void;
	sort: SearchSortDto;
	onSortChange: (sort: SearchSortDto) => void;
	columns: SearchResultColumn[];
	onColumnsChange: (columns: SearchResultColumn[]) => void;
	loadedSavedSearchId: string | null;
	onLoadedSavedSearchIdChange: (id: string | null) => void;
	/** The loaded saved search's stored filters, which "Edited" and Revert compare against. */
	loadedFilters: ElementFilter[] | null;
	onLoadedFiltersChange: (filters: ElementFilter[] | null) => void;
	savedSearches: SavedSearchResponseDto[];
	onSavedSearchesChange: (savedSearches: SavedSearchResponseDto[]) => void;
}

/** Picks the saved search or recent query the filters start from, beside a menu to save and manage it. */
export default function SavedSearchSelector({
	filters,
	onFiltersChange,
	sort,
	onSortChange,
	columns,
	onColumnsChange,
	loadedSavedSearchId,
	onLoadedSavedSearchIdChange,
	loadedFilters,
	onLoadedFiltersChange: setLoadedFilters,
	savedSearches,
	onSavedSearchesChange,
}: SavedSearchSelectorProps) {
	const [isSaveModalOpen, setIsSaveModalOpen] = useState(false);
	// Kept as they were when the modal opened, as the loaded one can change meanwhile.
	const [renamingSearch, setRenamingSearch] =
		useState<SavedSearchResponseDto | null>(null);
	const [deletingSearch, setDeletingSearch] =
		useState<SavedSearchResponseDto | null>(null);

	const loadedSavedSearch =
		savedSearches.find(s => s.id === loadedSavedSearchId) ?? null;
	const edited =
		loadedSavedSearchId !== null &&
		isLoadedSearchEdited(
			filters,
			sort,
			columns,
			loadedFilters,
			loadedSavedSearch,
		);

	useEffect(() => {
		if (!loadedSavedSearchId) return;
		void getSavedSearchFilters(loadedSavedSearchId).then(filterDtos => {
			setLoadedFilters(fromSavedSearchFilterDtos(filterDtos));
		});
	}, [loadedSavedSearchId, setLoadedFilters]);

	async function refresh(): Promise<void> {
		const list = await listSavedSearches();
		onSavedSearchesChange(list);
	}

	const scope: ElementScopeDto | null =
		loadedSavedSearchId !== null
			? { type: "savedSearch", savedSearchId: loadedSavedSearchId }
			: filters.length > 0
				? { type: "custom", filters }
				: null;

	function handlePick(picked: ElementScopeDto | null) {
		if (picked?.type === "savedSearch") {
			const savedSearch = savedSearches.find(
				search => search.id === picked.savedSearchId,
			);
			if (savedSearch) void handleSelect(savedSearch);
			return;
		}
		// The sort and columns came from the saved search, so they go with it.
		if (loadedSavedSearchId !== null) {
			onSortChange(DEFAULT_SEARCH_SORT);
			onColumnsChange(DEFAULT_COLUMNS);
		}
		handleUnload();
		onFiltersChange(picked?.filters ?? []);
	}

	async function handleSelect(savedSearch: SavedSearchResponseDto) {
		const filterDtos = await getSavedSearchFilters(savedSearch.id);
		const loaded = fromSavedSearchFilterDtos(filterDtos);
		onLoadedSavedSearchIdChange(savedSearch.id);
		onFiltersChange(loaded);
		onSortChange(savedSearchSort(savedSearch));
		onColumnsChange(knownColumns(savedSearch.columns));
		setLoadedFilters(loaded);
	}

	async function handleCreateNew(name: string) {
		const created = await createSavedSearch({
			name,
			filters: toSavedSearchFilterDtos(filters),
			sort,
			columns,
		});
		window.dispatchEvent(new Event(SAVED_SEARCHES_CHANGED));
		await refresh();
		onLoadedSavedSearchIdChange(created.id);
		setLoadedFilters(filters);
	}

	async function handleSaveExisting() {
		if (!loadedSavedSearchId) return;
		await updateSavedSearchFilters(loadedSavedSearchId, {
			filters: toSavedSearchFilterDtos(filters),
			sort,
			columns,
		});
		window.dispatchEvent(new Event(SAVED_SEARCHES_CHANGED));
		await refresh();
		setLoadedFilters(filters);
	}

	function handleRevert() {
		if (loadedFilters) onFiltersChange(loadedFilters);
		if (!loadedSavedSearch) return;
		onSortChange(savedSearchSort(loadedSavedSearch));
		onColumnsChange(knownColumns(loadedSavedSearch.columns));
	}

	function handleUnload() {
		onLoadedSavedSearchIdChange(null);
		setLoadedFilters(null);
	}

	async function handleRename(
		savedSearch: SavedSearchResponseDto,
		name: string,
	) {
		await renameSavedSearch(savedSearch.id, { name });
		window.dispatchEvent(new Event(SAVED_SEARCHES_CHANGED));
		await refresh();
	}

	async function handleDuplicate(savedSearch: SavedSearchResponseDto) {
		const duplicated = await duplicateSavedSearch(savedSearch.id);
		window.dispatchEvent(new Event(SAVED_SEARCHES_CHANGED));
		const filterDtos = await getSavedSearchFilters(duplicated.id);
		const loaded = fromSavedSearchFilterDtos(filterDtos);
		await refresh();
		onLoadedSavedSearchIdChange(duplicated.id);
		onFiltersChange(loaded);
		onSortChange(savedSearchSort(duplicated));
		onColumnsChange(knownColumns(duplicated.columns));
		setLoadedFilters(loaded);
	}

	async function handleDelete(savedSearch: SavedSearchResponseDto) {
		await deleteSavedSearch(savedSearch.id);
		window.dispatchEvent(new Event(SAVED_SEARCHES_CHANGED));
		await refresh();
		if (loadedSavedSearchId === savedSearch.id) {
			handleUnload();
		}
	}

	return (
		<>
			<Group gap={4} wrap="nowrap">
				<QuerySelect
					size="xs"
					aria-label="Saved search"
					value={scope}
					onChange={handlePick}
					savedSearches={savedSearches}
					customLabel="Unsaved search"
				/>
				<SavedSearchActionsMenu
					loaded={loadedSavedSearch !== null}
					edited={edited}
					modalOpened={
						isSaveModalOpen ||
						renamingSearch !== null ||
						deletingSearch !== null
					}
					onSave={() => void handleSaveExisting()}
					onSaveAsNew={() => setIsSaveModalOpen(true)}
					onRevert={handleRevert}
					onRename={() => setRenamingSearch(loadedSavedSearch)}
					onDuplicate={() => {
						if (loadedSavedSearch)
							void handleDuplicate(loadedSavedSearch);
					}}
					onDelete={() => setDeletingSearch(loadedSavedSearch)}
				/>
			</Group>

			<SaveSavedSearchModal
				opened={isSaveModalOpen}
				onClose={() => setIsSaveModalOpen(false)}
				onConfirm={name => void handleCreateNew(name)}
			/>
			{renamingSearch && (
				<RenameSavedSearchModal
					key={renamingSearch.id}
					opened
					initialName={renamingSearch.name}
					onClose={() => setRenamingSearch(null)}
					onConfirm={name => void handleRename(renamingSearch, name)}
				/>
			)}
			{deletingSearch && (
				<DeleteSavedSearchModal
					key={deletingSearch.id}
					opened
					savedSearchName={deletingSearch.name}
					onClose={() => setDeletingSearch(null)}
					onConfirm={() => void handleDelete(deletingSearch)}
				/>
			)}
		</>
	);
}
