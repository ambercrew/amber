import { Center, Loader } from "@mantine/core";

/** Stands in for the table during a slow search with no results to show yet. */
export default function ResultsLoader() {
	return (
		<Center py="md">
			<Loader size="sm" aria-label="Searching" />
		</Center>
	);
}
