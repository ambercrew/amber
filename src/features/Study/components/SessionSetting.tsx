import { ReactNode } from "react";
import { Group, Stack, Text } from "@mantine/core";

/** One of the session settings: its name, with its value beside it when the control doesn't show it. */
export default function SessionSetting({
	label,
	description,
	value,
	children,
}: {
	label: string;
	description: string;
	value?: string;
	children: ReactNode;
}) {
	return (
		<Stack gap="xs">
			<div>
				<Group justify="space-between" wrap="nowrap">
					<Text size="sm" fw={500}>
						{label}
					</Text>
					{value && <Text size="sm">{value}</Text>}
				</Group>
				<Text size="xs" c="dimmed">
					{description}
				</Text>
			</div>
			{children}
		</Stack>
	);
}
