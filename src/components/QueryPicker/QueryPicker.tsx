import { useState } from "react";
import { ActionIcon, Group } from "@mantine/core";
import { FilterIcon } from "../../config/icons";
import { getSavedQueryFilters } from "../../api/savedQueries/api/savedQueriesApi";
import { ElementFilter } from "../../api/savedQueries/dto/elementFilter";
import { ElementScopeDto } from "../../api/savedQueries/dto/elementScopeDto";
import { SavedQueryResponseDto } from "../../api/savedQueries/dto/savedQueryResponseDto";
import { SearchSortDto } from "../../api/search/dto/searchSortDto";
import AppTooltip from "../AppTooltip/AppTooltip";
import useApi from "../../hooks/useApi";
import { fromSavedQueryFilterDtos } from "../../utils/savedQueryFilterDto";
import {
	knownColumns,
	SearchResultColumn,
} from "../SearchResultsTable/searchResultColumns";
import { savedQuerySort } from "../../utils/searchSort";
import QueryBuilderModal from "./QueryBuilderModal";
import QuerySelect from "./QuerySelect";
import { QueryView, useUsedQueryView } from "./useUsedQueryView";

function savedQueryView(
	savedQuery: SavedQueryResponseDto | null,
): QueryView | null {
	return (
		savedQuery && {
			sort: savedQuerySort(savedQuery),
			columns: knownColumns(savedQuery.columns),
		}
	);
}

/**
 * A query dropdown with a button to edit the query yourself, starting from the current query, a
 * saved query included: the builder can save over it, as the Browser does.
 */
export default function QueryPicker({
	label,
	storageKey,
	value,
	onChange,
	savedQueries,
	defaultSort,
	error,
}: {
	/** The dropdown's accessible name. */
	label: string;
	/** Names the picker, so each remembers its own sort and columns. */
	storageKey: string;
	value: ElementScopeDto | null;
	onChange: (value: ElementScopeDto | null) => void;
	savedQueries: SavedQueryResponseDto[];
	/** The order without a query, only where a query's sort counts: it doesn't for studying. */
	defaultSort?: SearchSortDto;
	error?: string | null;
}) {
	const { callApi, errorMessage: loadError } = useApi();
	const savedQueryOf = (scope: ElementScopeDto | null) =>
		scope?.type === "savedQuery"
			? (savedQueries.find(query => query.id === scope.savedQueryId) ??
				null)
			: null;
	const savedQuery = savedQueryOf(value);
	const { view, setUsed } = useUsedQueryView(
		storageKey,
		value,
		savedQueryView(savedQuery),
	);
	const [queryModal, setQueryModal] = useState({
		opened: false,
		// Bumped on every open so the modal remounts with fresh state.
		key: 0,
		initialFilters: [] as ElementFilter[],
		initialSort: undefined as SearchSortDto | undefined,
		initialColumns: undefined as SearchResultColumn[] | undefined,
		initialSavedQueryId: null as string | null,
	});

	function openQueryModal(
		initialFilters: ElementFilter[],
		initialSort?: SearchSortDto,
		saved?: { id: string; columns: SearchResultColumn[] },
	) {
		setQueryModal(current => ({
			opened: true,
			key: current.key + 1,
			initialFilters,
			initialSort: view?.sort ?? initialSort,
			initialColumns: view?.columns ?? saved?.columns,
			initialSavedQueryId: saved?.id ?? null,
		}));
	}

	function handleOpen() {
		if (!savedQuery) {
			const custom = value?.type === "custom" ? value : null;
			openQueryModal(custom?.filters ?? [], custom?.sort);
			return;
		}
		void callApi(() => getSavedQueryFilters(savedQuery.id)).then(dtos => {
			if (dtos) {
				openQueryModal(
					fromSavedQueryFilterDtos(dtos),
					savedQuerySort(savedQuery),
					{
						id: savedQuery.id,
						columns: knownColumns(savedQuery.columns),
					},
				);
			}
		});
	}

	return (
		<>
			<Group gap="xs" wrap="nowrap" align="flex-start">
				<QuerySelect
					aria-label={label}
					value={value}
					onChange={scope => {
						setUsed(null);
						onChange(scope);
					}}
					savedQueries={savedQueries}
					error={error ?? loadError}
					flex={1}
					miw={0}
				/>
				<AppTooltip label="Edit query">
					<ActionIcon
						size="input-sm"
						variant="default"
						aria-label="Edit query"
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
				initialSavedQueryId={queryModal.initialSavedQueryId}
				defaultSort={defaultSort}
				onClose={() =>
					setQueryModal(current => ({ ...current, opened: false }))
				}
				onUse={(scope, used) => {
					setUsed(
						used && {
							scope,
							savedView: savedQueryView(savedQueryOf(scope)),
							view: used,
						},
					);
					onChange(scope);
				}}
			/>
		</>
	);
}
