import { useEffect, useState } from "react";
import { Group } from "@mantine/core";
import { ElementFilter } from "../../api/savedQueries/dto/elementFilter";
import { ElementScopeDto } from "../../api/savedQueries/dto/elementScopeDto";
import { SavedQueryResponseDto } from "../../api/savedQueries/dto/savedQueryResponseDto";
import {
	createSavedQuery,
	deleteSavedQuery,
	duplicateSavedQuery,
	getSavedQueryFilters,
	listSavedQueries,
	renameSavedQuery,
	updateSavedQueryFilters,
} from "../../api/savedQueries/api/savedQueriesApi";
import { SearchSortDto } from "../../api/search/dto/searchSortDto";
import { isLoadedQueryEdited } from "../../utils/isSavedQueryEdited";
import {
	DEFAULT_COLUMNS,
	knownColumns,
	SearchResultColumn,
} from "../SearchResultsTable/searchResultColumns";
import { DEFAULT_SEARCH_SORT, savedQuerySort } from "../../utils/searchSort";
import {
	fromSavedQueryFilterDtos,
	toSavedQueryFilterDtos,
} from "../../utils/savedQueryFilterDto";
import QuerySelect from "../QueryPicker/QuerySelect";
import SavedQueryActionsMenu from "./SavedQueryActionsMenu";
import { SAVED_QUERIES_CHANGED } from "../../types/events/savedQueriesChangedEvent";
import SaveSavedQueryModal from "./SaveSavedQueryModal";
import RenameSavedQueryModal from "./RenameSavedQueryModal";
import DeleteSavedQueryModal from "./DeleteSavedQueryModal";

interface SavedQuerySelectorProps {
	filters: ElementFilter[];
	onFiltersChange: (filters: ElementFilter[]) => void;
	sort: SearchSortDto;
	onSortChange: (sort: SearchSortDto) => void;
	columns: SearchResultColumn[];
	onColumnsChange: (columns: SearchResultColumn[]) => void;
	loadedSavedQueryId: string | null;
	onLoadedSavedQueryIdChange: (id: string | null) => void;
	/** The loaded saved query's stored filters, which "Edited" and Revert compare against. */
	loadedFilters: ElementFilter[] | null;
	onLoadedFiltersChange: (filters: ElementFilter[] | null) => void;
	savedQueries: SavedQueryResponseDto[];
	onSavedQueriesChange: (savedQueries: SavedQueryResponseDto[]) => void;
}

/** Picks the saved query or recent query the filters start from, beside a menu to save and manage it. */
export default function SavedQuerySelector({
	filters,
	onFiltersChange,
	sort,
	onSortChange,
	columns,
	onColumnsChange,
	loadedSavedQueryId,
	onLoadedSavedQueryIdChange,
	loadedFilters,
	onLoadedFiltersChange: setLoadedFilters,
	savedQueries,
	onSavedQueriesChange,
}: SavedQuerySelectorProps) {
	const [isSaveModalOpen, setIsSaveModalOpen] = useState(false);
	// Kept as they were when the modal opened, as the loaded one can change meanwhile.
	const [renamingQuery, setRenamingQuery] =
		useState<SavedQueryResponseDto | null>(null);
	const [deletingQuery, setDeletingQuery] =
		useState<SavedQueryResponseDto | null>(null);

	const loadedSavedQuery =
		savedQueries.find(s => s.id === loadedSavedQueryId) ?? null;
	const edited =
		loadedSavedQueryId !== null &&
		isLoadedQueryEdited(
			filters,
			sort,
			columns,
			loadedFilters,
			loadedSavedQuery,
		);

	useEffect(() => {
		if (!loadedSavedQueryId) return;
		void getSavedQueryFilters(loadedSavedQueryId).then(filterDtos => {
			setLoadedFilters(fromSavedQueryFilterDtos(filterDtos));
		});
	}, [loadedSavedQueryId, setLoadedFilters]);

	async function refresh(): Promise<void> {
		const list = await listSavedQueries();
		onSavedQueriesChange(list);
	}

	const scope: ElementScopeDto | null =
		loadedSavedQueryId !== null
			? { type: "savedQuery", savedQueryId: loadedSavedQueryId }
			: filters.length > 0
				? { type: "custom", filters }
				: null;

	function handlePick(picked: ElementScopeDto | null) {
		if (picked?.type === "savedQuery") {
			const savedQuery = savedQueries.find(
				query => query.id === picked.savedQueryId,
			);
			if (savedQuery) void handleSelect(savedQuery);
			return;
		}
		// The sort and columns came from the saved query, so they go with it.
		if (loadedSavedQueryId !== null) {
			onSortChange(DEFAULT_SEARCH_SORT);
			onColumnsChange(DEFAULT_COLUMNS);
		}
		handleUnload();
		onFiltersChange(picked?.filters ?? []);
	}

	async function handleSelect(savedQuery: SavedQueryResponseDto) {
		const filterDtos = await getSavedQueryFilters(savedQuery.id);
		const loaded = fromSavedQueryFilterDtos(filterDtos);
		onLoadedSavedQueryIdChange(savedQuery.id);
		onFiltersChange(loaded);
		onSortChange(savedQuerySort(savedQuery));
		onColumnsChange(knownColumns(savedQuery.columns));
		setLoadedFilters(loaded);
	}

	async function handleCreateNew(name: string) {
		const created = await createSavedQuery({
			name,
			filters: toSavedQueryFilterDtos(filters),
			sort,
			columns,
		});
		window.dispatchEvent(new Event(SAVED_QUERIES_CHANGED));
		await refresh();
		onLoadedSavedQueryIdChange(created.id);
		setLoadedFilters(filters);
	}

	async function handleSaveExisting() {
		if (!loadedSavedQueryId) return;
		await updateSavedQueryFilters(loadedSavedQueryId, {
			filters: toSavedQueryFilterDtos(filters),
			sort,
			columns,
		});
		window.dispatchEvent(new Event(SAVED_QUERIES_CHANGED));
		await refresh();
		setLoadedFilters(filters);
	}

	function handleRevert() {
		if (loadedFilters) onFiltersChange(loadedFilters);
		if (!loadedSavedQuery) return;
		onSortChange(savedQuerySort(loadedSavedQuery));
		onColumnsChange(knownColumns(loadedSavedQuery.columns));
	}

	function handleUnload() {
		onLoadedSavedQueryIdChange(null);
		setLoadedFilters(null);
	}

	async function handleRename(
		savedQuery: SavedQueryResponseDto,
		name: string,
	) {
		await renameSavedQuery(savedQuery.id, { name });
		window.dispatchEvent(new Event(SAVED_QUERIES_CHANGED));
		await refresh();
	}

	async function handleDuplicate(savedQuery: SavedQueryResponseDto) {
		const duplicated = await duplicateSavedQuery(savedQuery.id);
		window.dispatchEvent(new Event(SAVED_QUERIES_CHANGED));
		const filterDtos = await getSavedQueryFilters(duplicated.id);
		const loaded = fromSavedQueryFilterDtos(filterDtos);
		await refresh();
		onLoadedSavedQueryIdChange(duplicated.id);
		onFiltersChange(loaded);
		onSortChange(savedQuerySort(duplicated));
		onColumnsChange(knownColumns(duplicated.columns));
		setLoadedFilters(loaded);
	}

	async function handleDelete(savedQuery: SavedQueryResponseDto) {
		await deleteSavedQuery(savedQuery.id);
		window.dispatchEvent(new Event(SAVED_QUERIES_CHANGED));
		await refresh();
		if (loadedSavedQueryId === savedQuery.id) {
			handleUnload();
		}
	}

	return (
		<>
			<Group gap={4} wrap="nowrap">
				<QuerySelect
					size="xs"
					aria-label="Saved query"
					value={scope}
					onChange={handlePick}
					savedQueries={savedQueries}
					customLabel="Unsaved query"
				/>
				<SavedQueryActionsMenu
					loaded={loadedSavedQuery !== null}
					edited={edited}
					modalOpened={
						isSaveModalOpen ||
						renamingQuery !== null ||
						deletingQuery !== null
					}
					onSave={() => void handleSaveExisting()}
					onSaveAsNew={() => setIsSaveModalOpen(true)}
					onRevert={handleRevert}
					onRename={() => setRenamingQuery(loadedSavedQuery)}
					onDuplicate={() => {
						if (loadedSavedQuery)
							void handleDuplicate(loadedSavedQuery);
					}}
					onDelete={() => setDeletingQuery(loadedSavedQuery)}
				/>
			</Group>

			<SaveSavedQueryModal
				opened={isSaveModalOpen}
				onClose={() => setIsSaveModalOpen(false)}
				onConfirm={name => void handleCreateNew(name)}
			/>
			{renamingQuery && (
				<RenameSavedQueryModal
					key={renamingQuery.id}
					opened
					initialName={renamingQuery.name}
					onClose={() => setRenamingQuery(null)}
					onConfirm={name => void handleRename(renamingQuery, name)}
				/>
			)}
			{deletingQuery && (
				<DeleteSavedQueryModal
					key={deletingQuery.id}
					opened
					savedQueryName={deletingQuery.name}
					onClose={() => setDeletingQuery(null)}
					onConfirm={() => void handleDelete(deletingQuery)}
				/>
			)}
		</>
	);
}
