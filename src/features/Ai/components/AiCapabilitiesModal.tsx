import { Group, SimpleGrid, Stack, Text, ThemeIcon } from "@mantine/core";
import type { Icon } from "@phosphor-icons/react";
import AppModal from "../../../components/AppModal/AppModal";
import { AI_TOOL_ICONS, SnippetIcon } from "../../../config/icons";

interface AiCapabilitiesModalProps {
	opened: boolean;
	onClose: () => void;
}

interface Capability {
	icon: Icon;
	title: string;
	detail: string;
}

const READS: Capability[] = [
	{
		icon: AI_TOOL_ICONS.read_element,
		title: "What you have open",
		detail: "Its text, origin and cards",
	},
	{
		icon: AI_TOOL_ICONS.search_library,
		title: "Your library",
		detail: "Searched by text or name",
	},
	{
		icon: SnippetIcon,
		title: "What you attach",
		detail: "Snippets, pictures and uploaded files",
	},
];

const CHANGES: Capability[] = [
	{
		icon: AI_TOOL_ICONS.create_card,
		title: "Create cards",
		detail: "Questions or clozes",
	},
	{
		icon: AI_TOOL_ICONS.update_card,
		title: "Rewrite the open card",
		detail: "As a question or a cloze",
	},
	{
		icon: AI_TOOL_ICONS.clear_leech,
		title: "Clear a leech",
		detail: "Resumes the card if suspended",
	},
	{
		icon: AI_TOOL_ICONS.finish_extract,
		title: "Finish the open extract",
		detail: "Stops it coming up for review",
	},
];

function CapabilitySection({
	title,
	description,
	capabilities,
}: {
	title: string;
	description: string;
	capabilities: Capability[];
}) {
	return (
		<Stack gap="sm">
			<div>
				<Text fw={600}>{title}</Text>
				<Text size="xs" c="dimmed">
					{description}
				</Text>
			</div>
			{capabilities.map(({ icon: CapabilityIcon, title, detail }) => (
				<Group key={title} gap="sm" wrap="nowrap">
					<ThemeIcon variant="light" size="lg" radius="md">
						<CapabilityIcon size={18} />
					</ThemeIcon>
					<div>
						<Text size="sm">{title}</Text>
						<Text size="xs" c="dimmed">
							{detail}
						</Text>
					</div>
				</Group>
			))}
		</Stack>
	);
}

/** Groups what the AI's tools do by what it means to the user, so a new tool rarely needs an entry of its own. */
function AiCapabilitiesModal({ opened, onClose }: AiCapabilitiesModalProps) {
	return (
		<AppModal
			opened={opened}
			onClose={onClose}
			title="What the AI can do"
			size="lg">
			<Stack gap="lg">
				<SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xl">
					<CapabilitySection
						title="It can read"
						description="Nothing else besides your messages"
						capabilities={READS}
					/>
					<CapabilitySection
						title="It can change"
						description="Only once you approve it"
						capabilities={CHANGES}
					/>
				</SimpleGrid>
				<Text size="xs" c="dimmed">
					It can&apos;t read PDFs in your library. To ask about one,
					upload it to the chat.
				</Text>
			</Stack>
		</AppModal>
	);
}

export default AiCapabilitiesModal;
