import { Stack, Text } from "@mantine/core";
import { StudyScopeDto } from "../../../api/study/dto/studyScopeDto";
import { SavedQueryResponseDto } from "../../../api/savedQueries/dto/savedQueryResponseDto";
import QueryPicker from "../../../components/QueryPicker/QueryPicker";

export default function StudyScopeSettings({
	value,
	onChange,
	savedQueries,
	disabled,
}: {
	value: StudyScopeDto | null;
	onChange: (value: StudyScopeDto | null) => void;
	savedQueries: SavedQueryResponseDto[];
	disabled: boolean;
}) {
	return (
		<Stack gap={4}>
			<Text size="sm" fw={500}>
				Study scope
			</Text>
			<Text size="xs" c="dimmed">
				{disabled
					? "Can't be changed while a study session is running."
					: "Only study due elements matching a saved or recent query."}
			</Text>
			<QueryPicker
				label="Study scope"
				value={value}
				onChange={onChange}
				savedQueries={savedQueries}
				disabled={disabled}
			/>
		</Stack>
	);
}
