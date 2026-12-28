import { Group, Select, SelectProps, Text } from "@mantine/core";
import SettingsDto, { AiProvider } from "../../../api/settings/dto/settingsDto";
import AppTooltip from "../../../components/AppTooltip/AppTooltip";
import { AI_PROVIDER_GROUPS, AI_PROVIDERS } from "../../../config/aiProviders";
import { SelectedIcon } from "../../../config/icons";

const renderOption: SelectProps["renderOption"] = ({ option, checked }) => (
	<AppTooltip
		label={AI_PROVIDERS[option.value as AiProvider].description}
		multiline
		w={260}
		position="right">
		<Group justify="space-between" wrap="nowrap" flex={1}>
			<Text size="sm">{option.label}</Text>
			{checked && <SelectedIcon size={14} />}
		</Group>
	</AppTooltip>
);

interface AiProviderSelectProps {
	value: AiProvider;
	settings: SettingsDto["aiProviders"];
	onChange: (provider: AiProvider) => void;
}

/** Picks the AI provider, each described while the pointer is over it. */
function AiProviderSelect({
	value,
	settings,
	onChange,
}: AiProviderSelectProps) {
	const data = AI_PROVIDER_GROUPS.map(({ label, providers }) => ({
		group: label,
		items: providers
			.filter(provider => settings[provider].isAvailable)
			.map(value => ({ value, label: AI_PROVIDERS[value].label })),
	}));

	return (
		<Select
			aria-label="Provider"
			value={value}
			onChange={provider => provider && onChange(provider as AiProvider)}
			data={data}
			renderOption={renderOption}
			maxDropdownHeight={400}
			allowDeselect={false}
		/>
	);
}

export default AiProviderSelect;
