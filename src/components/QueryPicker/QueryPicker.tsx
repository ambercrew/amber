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

/**
 * A query dropdown with a button to set the filters yourself, starting from the current query, a
 * saved query included: the builder can save over it, as the Browser does.
 */
export default function QueryPicker({
	label,
	value,
	onChange,
	savedQueries,
	disabled,
	error,
}: {
	/** The dropdown's accessible name. */
	label: string;
	value: ElementScopeDto | null;
	onChange: (value: ElementScopeDto | null) => void;
	savedQueries: SavedQueryResponseDto[];
	disabled?: boolean;
	error?: string | null;
}) {
	const { callApi, errorMessage: loadError } = useApi();
	const customFilters = value?.type === "custom" ? value.filters : null;
	const savedQuery =
		value?.type === "savedQuery"
			? (savedQueries.find(query => query.id === value.savedQueryId) ??
				null)
			: null;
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
		saved?: {
			id: string;
			sort: SearchSortDto;
			columns: SearchResultColumn[];
		},
	) {
		setQueryModal(current => ({
			opened: true,
			key: current.key + 1,
			initialFilters,
			initialSort: saved?.sort,
			initialColumns: saved?.columns,
			initialSavedQueryId: saved?.id ?? null,
		}));
	}

	function handleOpen() {
		if (!savedQuery) {
			openQueryModal(customFilters ?? []);
			return;
		}
		void callApi(() => getSavedQueryFilters(savedQuery.id)).then(dtos => {
			if (dtos) {
				openQueryModal(fromSavedQueryFilterDtos(dtos), {
					id: savedQuery.id,
					sort: savedQuerySort(savedQuery),
					columns: knownColumns(savedQuery.columns),
				});
			}
		});
	}

	return (
		<>
			<Group gap="xs" wrap="nowrap" align="flex-start">
				<QuerySelect
					aria-label={label}
					value={value}
					onChange={onChange}
					savedQueries={savedQueries}
					disabled={disabled}
					error={error ?? loadError}
					flex={1}
					miw={0}
				/>
				<AppTooltip label="Set filters">
					<ActionIcon
						size="input-sm"
						variant="default"
						aria-label="Set filters"
						disabled={disabled}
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
				onClose={() =>
					setQueryModal(current => ({ ...current, opened: false }))
				}
				onUse={onChange}
			/>
		</>
	);
}
