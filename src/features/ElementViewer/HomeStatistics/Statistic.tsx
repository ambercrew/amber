import { Group, Skeleton, Stack, Text, ThemeIcon } from "@mantine/core";
import type { IconProps } from "@phosphor-icons/react";
import { ComponentType } from "react";

interface StatisticProps {
	icon?: ComponentType<IconProps>;
	label: string;
	/** Nullish while the statistics are loading. */
	value: string | null | undefined;
}

export default function Statistic({
	icon: Icon,
	label,
	value,
}: StatisticProps) {
	return (
		<Group gap="sm" wrap="nowrap">
			{Icon && (
				<ThemeIcon variant="light" size="lg">
					<Icon size={20} />
				</ThemeIcon>
			)}
			<Stack gap={0} miw={0}>
				<Text size="xs" c="dimmed" truncate>
					{label}
				</Text>
				{value == null ? (
					<Skeleton h={24} w={48} mt={2} />
				) : (
					<Text fw={600} size="lg">
						{value}
					</Text>
				)}
			</Stack>
		</Group>
	);
}
