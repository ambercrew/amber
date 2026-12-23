import { Box, Center, Loader, Text } from "@mantine/core";

const LOADER_SIZE = 14;

interface ResultCountProps {
	label: string;
	/** Whether a search has been running long enough to say so. */
	searching: boolean;
}

/** The result or selection count, or a loader in its place while the results shown are about to change. */
export default function ResultCount({ label, searching }: ResultCountProps) {
	return (
		<Box pos="relative">
			{/* Only faded out, so nothing beside it moves. */}
			<Text
				size="sm"
				c="dimmed"
				role="status"
				opacity={searching ? 0 : 1}
				style={{ whiteSpace: "nowrap" }}>
				{label}
			</Text>
			{searching && (
				<Center pos="absolute" inset={0}>
					<Loader size={LOADER_SIZE} aria-label="Searching" />
				</Center>
			)}
		</Box>
	);
}
