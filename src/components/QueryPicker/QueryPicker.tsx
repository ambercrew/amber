import { useState } from "react";
import { ActionIcon, Group } from "@mantine/core";
import { PencilSimpleIcon, PlusIcon } from "@phosphor-icons/react";
import { getSavedSearchFilters } from "../../api/savedSearches/api/savedSearchesApi";
import { ElementFilter } from "../../api/savedSearches/dto/elementFilter";
import { ElementScopeDto } from "../../api/savedSearches/dto/elementScopeDto";
import { SavedSearchResponseDto } from "../../api/savedSearches/dto/savedSearchResponseDto";
import { SearchSortDto } from "../../api/search/dto/searchSortDto";
import AppTooltip from "../AppTooltip/AppTooltip";
import useApi from "../../hooks/useApi";
import { fromSavedSearchFilterDtos } from "../../utils/savedSearchFilterDto";
import { savedSearchSort } from "../../utils/searchSort";
import QueryBuilderModal from "./QueryBuilderModal";
import QuerySelect from "./QuerySelect";

/**
 * A query dropdown with a button to build a new query or edit the current one, a saved search
 * included: the builder can save over it, as the Browser does.
 */
export default function QueryPicker({
	label,
	value,
	onChange,
	savedSearches,
	disabled,
	error,
}: {
	/** The dropdown's accessible name. */
	label: string;
	value: ElementScopeDto | null;
	onChange: (value: ElementScopeDto | null) => void;
	savedSearches: SavedSearchResponseDto[];
	disabled?: boolean;
	error?: string | null;
}) {
	const { callApi, errorMessage: loadError } = useApi();
	const customFilters = value?.type === "custom" ? value.filters : null;
	const savedSearch =
		value?.type === "savedSearch"
			? (savedSearches.find(
					search => search.id === value.savedSearchId,
				) ?? null)
			: null;
	const editing = customFilters !== null || savedSearch !== null;
	const buttonLabel = editing ? "Edit query" : "New query";
	const [queryModal, setQueryModal] = useState({
		opened: false,
		// Bumped on every open so the modal remounts with fresh state.
		key: 0,
		initialFilters: [] as ElementFilter[],
		initialSort: undefined as SearchSortDto | undefined,
		initialSavedSearchId: null as string | null,
	});

	function openQueryModal(
		initialFilters: ElementFilter[],
		saved?: { id: string; sort: SearchSortDto },
	) {
		setQueryModal(current => ({
			opened: true,
			key: current.key + 1,
			initialFilters,
			initialSort: saved?.sort,
			initialSavedSearchId: saved?.id ?? null,
		}));
	}

	function handleOpen() {
		if (!savedSearch) {
			openQueryModal(customFilters ?? []);
			return;
		}
		void callApi(() => getSavedSearchFilters(savedSearch.id)).then(dtos => {
			if (dtos) {
				openQueryModal(fromSavedSearchFilterDtos(dtos), {
					id: savedSearch.id,
					sort: savedSearchSort(savedSearch),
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
					savedSearches={savedSearches}
					disabled={disabled}
					error={error ?? loadError}
					flex={1}
					miw={0}
				/>
				<AppTooltip label={buttonLabel}>
					<ActionIcon
						size="input-sm"
						variant="default"
						aria-label={buttonLabel}
						disabled={disabled}
						onClick={handleOpen}>
						{editing ? (
							<PencilSimpleIcon size={16} />
						) : (
							<PlusIcon size={16} />
						)}
					</ActionIcon>
				</AppTooltip>
			</Group>
			<QueryBuilderModal
				key={queryModal.key}
				opened={queryModal.opened}
				initialFilters={queryModal.initialFilters}
				initialSort={queryModal.initialSort}
				initialSavedSearchId={queryModal.initialSavedSearchId}
				onClose={() =>
					setQueryModal(current => ({ ...current, opened: false }))
				}
				onUse={onChange}
			/>
		</>
	);
}
