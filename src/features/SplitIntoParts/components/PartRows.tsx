import { KeyboardEvent } from "react";
import { ActionIcon, Checkbox, Group, Text } from "@mantine/core";
import {
	LearningAssetJoinedPartResponseDto,
	LearningAssetPartResponseDto,
} from "../../../api/elements/dto/learningAssetPartsPreviewDto";
import AppTooltip from "../../../components/AppTooltip/AppTooltip";
import { MergeUpIcon, SeparateIcon } from "../../../config/icons";
import { countNoun } from "../../../utils/countNoun";

/** Space on a row's button presses it, where the tree would check the row. */
function keepSpaceFromTree(event: KeyboardEvent) {
	if (event.key === " ") event.stopPropagation();
}

interface PartRowProps {
	part: LearningAssetPartResponseDto;
	included: boolean;
	onIncludedChange: (included: boolean) => void;
	/** Joins it with the part above; none for the first. */
	onJoin?: () => void;
}

export function PartRow({
	part,
	included,
	onIncludedChange,
	onJoin,
}: PartRowProps) {
	return (
		<Group wrap="nowrap" gap="sm" py={4}>
			<Checkbox
				flex={1}
				label={part.title}
				checked={included}
				onChange={event =>
					onIncludedChange(event.currentTarget.checked)
				}
			/>
			<WordCount value={part.wordCount} />
			<AppTooltip label="Join with the part above" touch>
				<ActionIcon
					variant="subtle"
					color="gray"
					// Keeps its place, so the word counts stay in line.
					style={{ visibility: onJoin ? undefined : "hidden" }}
					aria-label={`Join ${part.title} with the part above`}
					onKeyDown={keepSpaceFromTree}
					onClick={onJoin}>
					<MergeUpIcon size={16} />
				</ActionIcon>
			</AppTooltip>
		</Group>
	);
}

interface JoinedPartRowProps {
	part: LearningAssetJoinedPartResponseDto;
	/** Undoes its join, when made by hand. */
	onSeparate: () => void;
}

export function JoinedPartRow({ part, onSeparate }: JoinedPartRowProps) {
	return (
		<Group wrap="nowrap" gap="sm" pl="xs">
			<Text size="xs" c="dimmed" flex={1}>
				{part.title}
			</Text>
			<WordCount value={part.wordCount} />
			<AppTooltip label="Make it a part again" touch>
				<ActionIcon
					variant="subtle"
					color="gray"
					style={{ visibility: part.byHand ? undefined : "hidden" }}
					aria-label={`Make ${part.title} a part again`}
					onKeyDown={keepSpaceFromTree}
					onClick={onSeparate}>
					<SeparateIcon size={16} />
				</ActionIcon>
			</AppTooltip>
		</Group>
	);
}

function WordCount({ value }: { value: number }) {
	return (
		<Text size="xs" c="dimmed" style={{ flexShrink: 0 }}>
			{countNoun(value, "word")}
		</Text>
	);
}
