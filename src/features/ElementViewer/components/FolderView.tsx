import {
	Anchor,
	Breadcrumbs,
	Button,
	Container,
	Group,
	Paper,
	Stack,
	Text,
} from "@mantine/core";
import { Link } from "react-router";
import PageTitle, {
	PAGE_TITLE_FONT_SIZE,
} from "../../../components/PageTitle/PageTitle";
import { FolderElementIcon, HomeIcon, ImportIcon } from "../../../config/icons";
import { useFolderTrail } from "../hooks/useFolderTrail";
import HomeStatistics from "../HomeStatistics/HomeStatistics";
import useAppDispatch from "../../../hooks/useAppDispatch";
import useAppSelector from "../../../hooks/useAppSelector";
import {
	selectCurrentElement,
	selectElementTree,
	selectElementTreeError,
	selectElementTreeIsLoading,
} from "../../../stores/elements/elementsSelectors";
import { openImportModal } from "../../../stores/app/appReducer";
import { paths } from "../../../paths";

export default function FolderView() {
	const dispatch = useAppDispatch();
	const currentElement = useAppSelector(selectCurrentElement);

	const tree = useAppSelector(selectElementTree);
	const isLoading = useAppSelector(selectElementTreeIsLoading);
	const error = useAppSelector(selectElementTreeError);
	// An empty tree that is still loading, or failed to, doesn't mean an empty collection.
	const isCollectionEmpty = tree.length === 0 && !isLoading && !error;

	// Nothing selected is the root of the tree, shown as "Home".
	const folder =
		currentElement?.type === "folder" ? currentElement.data : null;
	const trail = useFolderTrail(
		folder?.meta.elementId ?? null,
		folder?.meta.name ?? null,
	);

	const crumbs = trail.map((item, index) => {
		const isCurrent = index === trail.length - 1;
		return (
			<Anchor
				key={item.id}
				component={Link}
				to={paths.element("folder", item.id)}
				inherit
				c={isCurrent ? "inherit" : "dimmed"}
				fw={isCurrent ? 700 : undefined}
				underline="hover">
				{item.name}
			</Anchor>
		);
	});

	return (
		<Container size="md" py="lg">
			<Stack gap="md">
				<Paper withBorder p="md">
					<Stack gap="lg">
						<PageTitle
							icon={folder ? <FolderElementIcon /> : <HomeIcon />}
							title={
								trail.length === 0 ? (
									"Home"
								) : (
									<Group
										gap="xs"
										wrap="nowrap"
										miw={0}
										align="baseline">
										<Text fz={PAGE_TITLE_FONT_SIZE}>/</Text>
										{/* Mantine keeps each crumb on one line, so a long name would overflow. */}
										<Breadcrumbs
											fz={PAGE_TITLE_FONT_SIZE}
											separator="/"
											miw={0}
											styles={{
												breadcrumb: {
													whiteSpace: "normal",
													overflowWrap: "anywhere",
													lineHeight: 1.3,
												},
											}}>
											{crumbs}
										</Breadcrumbs>
									</Group>
								)
							}
							description={
								folder
									? "Import content into this folder, or pick one of its elements from the sidebar."
									: isCollectionEmpty
										? "The root of your collection. Import something to get started."
										: "The root of your collection. Pick an element from the sidebar to open it."
							}
						/>

						<Group>
							<Button
								variant="default"
								size="xl"
								h="auto"
								py="md"
								onClick={() => dispatch(openImportModal())}>
								<Stack align="center" gap={4}>
									<ImportIcon size={28} />
									<Text>Import file or web page…</Text>
								</Stack>
							</Button>
						</Group>
					</Stack>
				</Paper>
				{!folder && <HomeStatistics />}
			</Stack>
		</Container>
	);
}
