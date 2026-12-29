import RequiredNumberInput from "../../../components/RequiredNumberInput/RequiredNumberInput";
import SessionSetting from "./SessionSetting";

const MAX_DAYS = 36500;

/** Picks how many days ahead the session reaches, the running one or the next; `null` for only what's due. */
export default function StudyAheadSettings({
	value,
	onChange,
	isStudying,
}: {
	value: number | null;
	onChange: (daysAhead: number | null) => void;
	isStudying: boolean;
}) {
	const days = value ?? 0;

	return (
		<SessionSetting
			label="Study ahead"
			description={`Adds what's due in the coming days, for ${isStudying ? "this" : "the next"} session only.`}>
			<RequiredNumberInput
				aria-label="Days ahead"
				min={0}
				max={MAX_DAYS}
				clampBehavior="strict"
				suffix={days === 1 ? " day" : " days"}
				value={days}
				onChange={typed => onChange(typed === 0 ? null : typed)}
			/>
		</SessionSetting>
	);
}
