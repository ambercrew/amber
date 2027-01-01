import {
	Anchor,
	Box,
	Breadcrumbs,
	Button,
	Container,
	Group,
	Paper,
	SimpleGrid,
	Stack,
	Text,
} from "@mantine/core";
import type { Icon } from "@phosphor-icons/react";
import { Link } from "react-router";
import PageTitle, {
	PAGE_TITLE_FONT_SIZE,
} from "../../../components/PageTitle/PageTitle";
import {
	FolderElementIcon,
	HomeIcon,
	ImportIcon,
	ReturnToSessionIcon,
	StudyModeIcon,
} from "../../../config/icons";
import { useRunCommand } from "../../../commands/useRunCommand";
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
import { selectStudyReturnItem } from "../../../stores/study/studySelectors";
import { openImportModal } from "../../../stores/app/appReducer";
import { paths } from "../../../paths";

// Two buttons side by side; with less room, each takes a whole row.
const LARGE_BUTTONS_WIDTH = "33rem";

export default function FolderView() {
	const dispatch = useAppDispatch();
	const runCommand = useRunCommand();
	const currentElement = useAppSelector(selectCurrentElement);
	// Not the session's status, which changes before the first element opens and would flash the other label.
	const canReturn = useAppSelector(selectStudyReturnItem) !== null;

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
										: undefined
							}
						/>

						<Box maw={LARGE_BUTTONS_WIDTH}>
							<SimpleGrid
								type="container"
								cols={{ base: 1, "32rem": 2 }}
								spacing="md">
								<LargeButton
									icon={ImportIcon}
									label="Import file or web page…"
									onClick={() => dispatch(openImportModal())}
								/>
								{!folder && (
									<LargeButton
										icon={
											canReturn
												? ReturnToSessionIcon
												: StudyModeIcon
										}
										label={
											canReturn
												? "Return to session"
												: "Study what's due"
										}
										onClick={() =>
											runCommand(
												canReturn
													? "return-to-study-session"
													: "enter-study-mode",
											)
										}
									/>
								)}
							</SimpleGrid>
						</Box>
					</Stack>
				</Paper>
				{!folder && <HomeStatistics />}
			</Stack>
		</Container>
	);
}

interface LargeButtonProps {
	icon: Icon;
	label: string;
	onClick: () => void;
}

function LargeButton({ icon: ButtonIcon, label, onClick }: LargeButtonProps) {
	return (
		<Button variant="default" size="xl" h="auto" py="md" onClick={onClick}>
			<Stack align="center" gap={4}>
				<ButtonIcon size={28} />
				<Text>{label}</Text>
			</Stack>
		</Button>
	);
}
