import { StudyScopeDto } from "../../../api/study/dto/studyScopeDto";
import { SavedQueryResponseDto } from "../../../api/savedQueries/dto/savedQueryResponseDto";
import QueryPicker from "../../../components/QueryPicker/QueryPicker";
import SessionSetting from "./SessionSetting";

export default function StudyScopeSettings({
	value,
	onChange,
	savedQueries,
}: {
	value: StudyScopeDto | null;
	onChange: (value: StudyScopeDto | null) => void;
	savedQueries: SavedQueryResponseDto[];
}) {
	return (
		<SessionSetting
			label="Study scope"
			description="Only study elements matching a saved or recent query.">
			<QueryPicker
				label="Study scope"
				storageKey="study"
				value={value}
				onChange={onChange}
				savedQueries={savedQueries}
			/>
		</SessionSetting>
	);
}
