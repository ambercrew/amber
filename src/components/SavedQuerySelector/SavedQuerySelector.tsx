import { ReactNode, useEffect, useRef, useState } from "react";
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
import useApi from "../../hooks/useApi";
import { COMPACT_SPACING } from "../FloatingMenuBar/floatingMenuBarItems";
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
	/** What an unsaved query without its own sort goes back to when picked. Without it, the current sort stays. */
	defaultSort?: SearchSortDto;
	columns: SearchResultColumn[];
	onColumnsChange: (columns: SearchResultColumn[]) => void;
	loadedSavedQueryId: string | null;
	onLoadedSavedQueryIdChange: (id: string | null) => void;
	/** The loaded saved query's stored filters, which "Edited" and Revert compare against. */
	loadedFilters: ElementFilter[] | null;
	onLoadedFiltersChange: (filters: ElementFilter[] | null) => void;
	savedQueries: SavedQueryResponseDto[];
	onSavedQueriesChange: (savedQueries: SavedQueryResponseDto[]) => void;
	/** Menu items for what else can be done with the query, first in its menu. */
	queryActions?: ReactNode;
}

/** Picks the saved query or recent query the filters start from, beside a menu to save and manage it. */
export default function SavedQuerySelector({
	filters,
	onFiltersChange,
	sort,
	onSortChange,
	defaultSort,
	columns,
	onColumnsChange,
	loadedSavedQueryId,
	onLoadedSavedQueryIdChange,
	loadedFilters,
	onLoadedFiltersChange: setLoadedFilters,
	savedQueries,
	onSavedQueriesChange,
	queryActions,
}: SavedQuerySelectorProps) {
	const { callApi, errorMessage, clearErrorMessage } = useApi();
	// Saved queries can load out of order; only the latest one picked may show.
	const latestPick = useRef(0);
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
		let outdated = false;
		void callApi(() => getSavedQueryFilters(loadedSavedQueryId)).then(
			filterDtos => {
				if (filterDtos && !outdated)
					setLoadedFilters(fromSavedQueryFilterDtos(filterDtos));
			},
		);
		return () => {
			outdated = true;
		};
	}, [callApi, loadedSavedQueryId, setLoadedFilters]);

	/** Runs one action, showing its error under the picker. */
	function run(action: () => Promise<void>) {
		clearErrorMessage();
		void callApi(action);
	}

	/** Never rejects, as the change before it did go through. */
	async function refresh(): Promise<void> {
		window.dispatchEvent(new Event(SAVED_QUERIES_CHANGED));
		const list = await callApi(listSavedQueries);
		if (list) onSavedQueriesChange(list);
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
			if (savedQuery) run(() => handleSelect(savedQuery));
			return;
		}
		latestPick.current++;
		clearErrorMessage();
		// The sort and columns came from the saved query, so they go with it.
		if (loadedSavedQueryId !== null) {
			onSortChange(DEFAULT_SEARCH_SORT);
			onColumnsChange(DEFAULT_COLUMNS);
		}
		const pickedSort = picked?.sort ?? defaultSort;
		if (pickedSort) onSortChange(pickedSort);
		handleUnload();
		onFiltersChange(picked?.filters ?? []);
	}

	async function handleSelect(savedQuery: SavedQueryResponseDto) {
		const pick = ++latestPick.current;
		const filterDtos = await getSavedQueryFilters(savedQuery.id);
		if (pick !== latestPick.current) return;
		const loaded = fromSavedQueryFilterDtos(filterDtos);
		onLoadedSavedQueryIdChange(savedQuery.id);
		onFiltersChange(loaded);
		onSortChange(savedQuerySort(savedQuery));
		onColumnsChange(knownColumns(savedQuery.columns));
		setLoadedFilters(loaded);
	}

	async function handleCreateNew(name: string) {
		clearErrorMessage();
		const created = await createSavedQuery({
			name,
			filters: toSavedQueryFilterDtos(filters),
			sort,
			columns,
		});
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
		await refresh();
		setLoadedFilters(filters);
	}

	function handleRevert() {
		clearErrorMessage();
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
		clearErrorMessage();
		await renameSavedQuery(savedQuery.id, { name });
		await refresh();
	}

	async function handleDuplicate(savedQuery: SavedQueryResponseDto) {
		const duplicated = await duplicateSavedQuery(savedQuery.id);
		await refresh();
		await handleSelect(duplicated);
	}

	async function handleDelete(savedQuery: SavedQueryResponseDto) {
		await deleteSavedQuery(savedQuery.id);
		await refresh();
		if (loadedSavedQueryId === savedQuery.id) {
			handleUnload();
		}
	}

	return (
		<>
			<Group gap={COMPACT_SPACING} wrap="nowrap" align="flex-start">
				<QuerySelect
					size="xs"
					flex={1}
					miw={0}
					aria-label="Saved query"
					value={scope}
					onChange={handlePick}
					savedQueries={savedQueries}
					customLabel="Unsaved query"
					error={errorMessage}
				/>
				<SavedQueryActionsMenu
					queryActions={queryActions}
					loaded={loadedSavedQuery !== null}
					edited={edited}
					modalOpened={
						isSaveModalOpen ||
						renamingQuery !== null ||
						deletingQuery !== null
					}
					onSave={() => run(handleSaveExisting)}
					onSaveAsNew={() => setIsSaveModalOpen(true)}
					onRevert={handleRevert}
					onRename={() => setRenamingQuery(loadedSavedQuery)}
					onDuplicate={() => {
						if (loadedSavedQuery)
							run(() => handleDuplicate(loadedSavedQuery));
					}}
					onDelete={() => setDeletingQuery(loadedSavedQuery)}
				/>
			</Group>

			<SaveSavedQueryModal
				opened={isSaveModalOpen}
				onClose={() => setIsSaveModalOpen(false)}
				onConfirm={handleCreateNew}
			/>
			{renamingQuery && (
				<RenameSavedQueryModal
					key={renamingQuery.id}
					opened
					initialName={renamingQuery.name}
					onClose={() => setRenamingQuery(null)}
					onConfirm={name => handleRename(renamingQuery, name)}
				/>
			)}
			{deletingQuery && (
				<DeleteSavedQueryModal
					key={deletingQuery.id}
					opened
					savedQueryName={deletingQuery.name}
					onClose={() => setDeletingQuery(null)}
					onConfirm={() => run(() => handleDelete(deletingQuery))}
				/>
			)}
		</>
	);
}
