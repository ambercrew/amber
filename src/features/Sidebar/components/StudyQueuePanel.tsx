import {
	Box,
	Button,
	Divider,
	Group,
	Progress,
	Stack,
	Text,
	VisuallyHidden,
} from "@mantine/core";
import type { Icon, IconProps } from "@phosphor-icons/react";
import { ReactElement, useEffect, useMemo, useState } from "react";
import { getReviewedTodayCount } from "../../../api/statistics/api/statisticsApi";
import { commandIcon } from "../../../commands/commandIcon";
import AppTooltip from "../../../components/AppTooltip/AppTooltip";
import {
	CardElementIcon,
	ExtractElementIcon,
	LearningAssetElementIcon,
} from "../../../config/icons";
import { OPEN_STUDY_SESSION_SETTINGS_SHORTCUT } from "../../../config/shortcuts";
import useApi from "../../../hooks/useApi";
import useAppDispatch from "../../../hooks/useAppDispatch";
import useAppSelector from "../../../hooks/useAppSelector";
import { selectStudyQueue } from "../../../stores/study/studySelectors";
import { openStudySessionSettingsModal } from "../../../stores/app/appReducer";
import { useDueElementsPreview } from "../../Study/hooks/useDueElementsPreview";
import { ElementNodeType } from "../../../types/elements/elementNodeType";
import PanelHeader from "../../../components/PanelHeader/PanelHeader";
import StudyQueueList from "./StudyQueueList";
import { useCurrentStudyScopeLabel } from "../hooks/useCurrentStudyScopeLabel";

// Only the types that can actually be due, in the order they're shown.
const COUNTED_TYPES: {
	type: ElementNodeType;
	icon: Icon;
	singular: string;
	plural: string;
}[] = [
	{
		type: "learningAsset",
		icon: LearningAssetElementIcon,
		singular: "learning asset",
		plural: "learning assets",
	},
	{
		type: "extract",
		icon: ExtractElementIcon,
		singular: "extract",
		plural: "extracts",
	},
	{ type: "card", icon: CardElementIcon, singular: "card", plural: "cards" },
];

const TYPE_ICON_SIZE = 16;

function StudyQueuePanel() {
	const dispatch = useAppDispatch();
	const queue = useAppSelector(selectStudyQueue);
	const { callApi } = useApi();
	const [reviewedToday, setReviewedToday] = useState<number | null>(null);

	const scopeLabel = useCurrentStudyScopeLabel();
	const loaded = useDueElementsPreview();

	// The queue shrinks as elements are reviewed, so refetch alongside it.
	useEffect(() => {
		let isStale = false;
		void callApi(getReviewedTodayCount).then(count => {
			if (!isStale && count !== undefined) setReviewedToday(count);
		});
		return () => {
			isStale = true;
		};
	}, [callApi, queue]);

	const counts = useMemo(
		() =>
			queue.reduce<Partial<Record<ElementNodeType, number>>>(
				(acc, { elementId }) => {
					acc[elementId.type] = (acc[elementId.type] ?? 0) + 1;
					return acc;
				},
				{},
			),
		[queue],
	);

	const hasElementsAhead = queue.some(({ aheadOf }) => aheadOf);

	const progress =
		reviewedToday === null
			? null
			: Math.round(
					(reviewedToday / (reviewedToday + queue.length)) * 100,
				);

	const header = (
		<PanelHeader
			title="Study queue"
			actions={[
				{
					icon: commandIcon(
						"open-study-session-settings",
					) as ReactElement<IconProps>,
					label: "Study session settings",
					shortcut: OPEN_STUDY_SESSION_SETTINGS_SHORTCUT,
					note: scopeLabel ? `Scoped to: ${scopeLabel}` : undefined,
					onClick: () => dispatch(openStudySessionSettingsModal()),
				},
			]}
		/>
	);

	if (queue.length === 0) {
		return (
			<Stack p="md" gap="xs">
				{header}
				{loaded && (
					<Stack gap="xs" align="flex-start">
						<Text size="sm" c="dimmed">
							{scopeLabel
								? `Nothing due in “${scopeLabel}”.`
								: "Nothing due right now."}
						</Text>
						<Button
							variant="default"
							size="xs"
							onClick={() =>
								dispatch(openStudySessionSettingsModal())
							}>
							Study ahead
						</Button>
					</Stack>
				)}
			</Stack>
		);
	}

	return (
		<Stack gap={0} py="xs">
			<Box px="md" py="sm">
				<Stack gap="xs">
					{header}
					<Text fw={500}>
						{queue.length.toLocaleString()}{" "}
						{hasElementsAhead ? "to study" : "due"}
					</Text>
					<Progress value={progress ?? 0} size="sm" radius="xl" />
					<Group justify="space-between" wrap="nowrap">
						{/* Every type, so none moves when another runs out. */}
						<Group gap="sm" c="dimmed">
							{COUNTED_TYPES.map(
								({
									type,
									icon: TypeIcon,
									singular,
									plural,
								}) => {
									const count = counts[type] ?? 0;
									const name =
										count === 1 ? singular : plural;
									return (
										<AppTooltip
											key={type}
											label={`${count.toLocaleString()} ${name}`}
											touch>
											<Group gap={4} wrap="nowrap">
												<TypeIcon
													size={TYPE_ICON_SIZE}
												/>
												<Text size="sm">
													{count.toLocaleString()}
													<VisuallyHidden>
														{" "}
														{name}
													</VisuallyHidden>
												</Text>
											</Group>
										</AppTooltip>
									);
								},
							)}
						</Group>
						{progress !== null && (
							<AppTooltip
								label={
									hasElementsAhead
										? "Share done, including what you study ahead"
										: "Share of today's reviews done"
								}
								touch>
								<Text size="sm" c="dimmed" flex="none">
									{progress}%
								</Text>
							</AppTooltip>
						)}
					</Group>
				</Stack>
			</Box>
			<Divider mb="xs" />
			<StudyQueueList queue={queue} />
		</Stack>
	);
}

export default StudyQueuePanel;
