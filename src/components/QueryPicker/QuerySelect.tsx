import { useMemo } from "react";
import { Select, SelectProps } from "@mantine/core";
import AppTooltip from "../AppTooltip/AppTooltip";
import { ElementScopeDto } from "../../api/savedSearches/dto/elementScopeDto";
import { SavedSearchResponseDto } from "../../api/savedSearches/dto/savedSearchResponseDto";
import {
	CUSTOM_QUERY_LABEL,
	useCustomQueryLabels,
	useStudyScopeLabel,
} from "./useStudyScopeLabel";
import { isSameQuery, useRecentCustomQueries } from "./useRecentCustomQueries";

const PLACEHOLDER = "Everything";
const CUSTOM = "custom";
const SAVED_PREFIX = "saved:";
const RECENT_PREFIX = "recent:";

function toValue(
	scope: ElementScopeDto | null,
	isActive: boolean,
	recentIndex: number,
): string | null {
	if (!scope || !isActive) return null;
	if (scope.type === "savedSearch") {
		return `${SAVED_PREFIX}${scope.savedSearchId}`;
	}
	return recentIndex === -1 ? CUSTOM : `${RECENT_PREFIX}${recentIndex}`;
}

type QuerySelectProps = Omit<SelectProps, "data" | "value" | "onChange"> & {
	value: ElementScopeDto | null;
	onChange: (value: ElementScopeDto | null) => void;
	savedSearches: SavedSearchResponseDto[];
	/** What to call a custom query, a recent one included, where its filters are shown beside it. */
	customLabel?: string;
};

/** Picks a recent custom query or a saved search; cleared, it means everything. */
export default function QuerySelect({
	value,
	onChange,
	savedSearches,
	customLabel,
	...selectProps
}: QuerySelectProps) {
	const label = useStudyScopeLabel(value, savedSearches);
	const customFilters = value?.type === "custom" ? value.filters : null;
	const { recents } = useRecentCustomQueries();
	// A recent query is selected in its own group rather than listed on its own.
	const recentIndex = useMemo(
		() =>
			customFilters && !customLabel
				? recents.findIndex(query => isSameQuery(query, customFilters))
				: -1,
		[recents, customFilters, customLabel],
	);
	const recentLabels = useCustomQueryLabels(recents);

	function handleSelect(selected: string | null) {
		if (!selected) onChange(null);
		else if (selected.startsWith(RECENT_PREFIX)) {
			const index = Number(selected.slice(RECENT_PREFIX.length));
			onChange({ type: "custom", filters: recents[index] });
		} else if (selected.startsWith(SAVED_PREFIX)) {
			onChange({
				type: "savedSearch",
				savedSearchId: selected.slice(SAVED_PREFIX.length),
			});
		}
	}

	const data = [
		...(customFilters && recentIndex === -1
			? [
					{
						value: CUSTOM,
						label: customLabel ?? label ?? CUSTOM_QUERY_LABEL,
					},
				]
			: []),
		// Named, deliberate choices first; recent unsaved queries are the fallback.
		...(savedSearches.length > 0
			? [
					{
						group: "Saved searches",
						items: savedSearches.map(search => ({
							value: `${SAVED_PREFIX}${search.id}`,
							label: search.name,
						})),
					},
				]
			: []),
		...(recents.length > 0
			? [
					{
						group: "Recent queries",
						items: recentLabels.map((recentLabel, index) => ({
							value: `${RECENT_PREFIX}${index}`,
							label: recentLabel,
						})),
					},
				]
			: []),
	];

	// The filters beside it already say what a named custom query is.
	const fullName = customFilters && customLabel ? null : label;

	return (
		// Disabled rather than left out, which would remount the field on picking.
		<AppTooltip
			label={fullName ?? PLACEHOLDER}
			disabled={!fullName}
			multiline
			maw={320}>
			<Select
				data={data}
				value={toValue(value, label !== null, recentIndex)}
				onChange={handleSelect}
				allowDeselect={false}
				searchable
				clearable
				clearButtonProps={{
					// Mantine hides it from the keyboard and screen readers, which have no other way to clear.
					tabIndex: 0,
					"aria-hidden": false,
					"aria-label": "Clear search",
				}}
				placeholder={PLACEHOLDER}
				nothingFoundMessage="No saved searches or recent queries"
				{...selectProps}
			/>
		</AppTooltip>
	);
}
