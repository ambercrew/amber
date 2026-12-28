import { Loader, Table, Text } from "@mantine/core";
import { ReactNode, useEffect, useState } from "react";
import { SearchElementResultDto } from "../../api/search/dto/searchElementResultDto";
import { getEffectiveStudyProfile } from "../../api/study/api/studyProfileApi";
import useApi from "../../hooks/useApi";
import { formatDateTime } from "../../utils/formatDate";
import { formatPriorityPercentile } from "../../utils/formatPriorityPercentile";
import AppDrawer from "../AppDrawer/AppDrawer";
import { elementTypeLabel, NO_VALUE, statusLabel } from "./resultLabels";
import { SearchResultColumn, searchResultColumns } from "./searchResultColumns";

/** Fits every row under a two-line name, as Mantine's `auto` fills the screen; scrolls when there's more. */
const HEIGHT = "min(80dvh, 31rem)";
const LABEL_WIDTH = "9rem";

function dateTime(value: string | null) {
	return value ? formatDateTime(value) : NO_VALUE;
}

/** Looked up here, as the search only does so while its column is shown. */
function EffectiveProfileName({ result }: { result: SearchElementResultDto }) {
	const { type, id } = result;
	const { callApi, errorMessage } = useApi();
	const [name, setName] = useState<string | null>(null);

	useEffect(() => {
		let stale = false;
		void callApi(() => getEffectiveStudyProfile({ type, id })).then(
			effective => {
				if (effective && !stale) setName(effective.profile.name);
			},
		);
		return () => {
			stale = true;
		};
	}, [callApi, type, id]);

	if (errorMessage)
		return (
			<Text size="sm" c="red">
				{errorMessage}
			</Text>
		);
	return name ?? <Loader size="xs" aria-label="Loading" />;
}

interface ResultDetailsDrawerProps {
	/** Kept while it closes, so it doesn't empty as it slides away. */
	result: SearchElementResultDto | null;
	opened: boolean;
	onClose: () => void;
	profileNames?: Map<string, string>;
	sourceTitles?: Map<string, string>;
}

/** Everything a narrow table has no room for: a result's whole name and every column's value. */
export default function ResultDetailsDrawer({
	result,
	opened,
	onClose,
	profileNames,
	sourceTitles,
}: ResultDetailsDrawerProps) {
	function valueOf(
		column: SearchResultColumn,
		shown: SearchElementResultDto,
	): ReactNode {
		switch (column) {
			case "type":
				return elementTypeLabel(shown.type);
			case "status":
				return statusLabel(shown.status);
			case "priority":
				return formatPriorityPercentile(shown.priority.percentile);
			case "due":
				return dateTime(shown.due);
			case "lastReviewed":
				return dateTime(shown.lastReviewed);
			case "lapses":
				return shown.lapses ?? NO_VALUE;
			case "studyProfile":
				return (
					profileNames?.get(shown.studyProfileId ?? "") ?? (
						<EffectiveProfileName
							key={`${shown.type}-${shown.id}`}
							result={shown}
						/>
					)
				);
			case "source":
				return (
					sourceTitles?.get(shown.bibliographicalSourceId ?? "") ??
					NO_VALUE
				);
			case "created":
				return dateTime(shown.createdAt);
			case "modified":
				return dateTime(shown.modifiedAt);
			case "tags":
				return shown.tags.join(", ") || NO_VALUE;
		}
	}

	return (
		<AppDrawer
			opened={opened}
			onClose={onClose}
			position="bottom"
			size={HEIGHT}
			title={
				<Text
					inherit
					component="span"
					// Else a long file name or URL pushes the close button out of view.
					style={{ overflowWrap: "anywhere" }}>
					{result?.name}
				</Text>
			}>
			{result && (
				<Table
					variant="vertical"
					layout="fixed"
					withRowBorders={false}
					style={{ overflowWrap: "anywhere" }}>
					<Table.Tbody>
						{searchResultColumns.map(({ id, label }) => (
							<Table.Tr key={id}>
								<Table.Th w={LABEL_WIDTH}>{label}</Table.Th>
								<Table.Td>{valueOf(id, result)}</Table.Td>
							</Table.Tr>
						))}
					</Table.Tbody>
				</Table>
			)}
		</AppDrawer>
	);
}
