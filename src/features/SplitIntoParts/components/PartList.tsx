import { useMemo } from "react";
import {
	Box,
	Checkbox,
	Divider,
	Paper,
	ScrollArea,
	Text,
	Tree,
	getTreeExpandedState,
	useTree,
} from "@mantine/core";
import {
	LearningAssetJoinedPartResponseDto,
	LearningAssetPartResponseDto,
} from "../../../api/elements/dto/learningAssetPartsPreviewDto";
import { countNoun } from "../../../utils/countNoun";
import { partKeyOf } from "../utils/partKeyOf";
import { partTreeOf } from "../utils/partTree";
import { JoinedPartRow, PartRow } from "./PartRows";

const LIST_MAX_HEIGHT = "40vh";

interface PartListProps {
	parts: LearningAssetPartResponseDto[];
	/** Keys of the parts left out. */
	excludedKeys: ReadonlySet<string>;
	onExcludedKeysChange: (keys: ReadonlySet<string>) => void;
	onJoin: (part: LearningAssetPartResponseDto) => void;
	/** Undoes a join made by hand. */
	onSeparate: (part: LearningAssetJoinedPartResponseDto) => void;
}

/** The parts to choose from as a tree, with what was joined into each under it, below a row choosing them all. */
function PartList({
	parts,
	excludedKeys,
	onExcludedKeysChange,
	onJoin,
	onSeparate,
}: PartListProps) {
	const keys = parts.map(part => partKeyOf(part));
	const chosenCount = keys.filter(key => !excludedKeys.has(key)).length;
	const allChosen = chosenCount === parts.length;

	function setIncluded(key: string, included: boolean) {
		const next = new Set(excludedKeys);
		if (included) next.delete(key);
		else next.add(key);
		onExcludedKeysChange(next);
	}

	// Kept while the parts are the same, as Tree starts over, reporting its state, on a new array.
	const { data, joinedByValue } = useMemo(() => partTreeOf(parts), [parts]);
	const tree = useTree({
		// Always fully expanded, so a join made just now shows.
		expandedState: getTreeExpandedState(data, "*"),
		checkedState: keys.filter(key => !excludedKeys.has(key)),
		checkStrictly: true,
		onCheckedStateChange: checked => {
			const excluded = keys.filter(key => !checked.includes(key));
			if (excluded.length !== parts.length - chosenCount)
				onExcludedKeysChange(new Set(excluded));
		},
	});

	function renderRow(value: string) {
		const joinedPart = joinedByValue.get(value);
		if (joinedPart)
			return (
				<JoinedPartRow
					part={joinedPart}
					onSeparate={() => onSeparate(joinedPart)}
				/>
			);
		const index = keys.indexOf(value);
		const part = parts[index];
		return (
			<PartRow
				part={part}
				included={!excludedKeys.has(value)}
				onIncludedChange={included => setIncluded(value, included)}
				onJoin={index > 0 ? () => onJoin(part) : undefined}
			/>
		);
	}

	return (
		<Paper withBorder>
			<Box px="sm" py="xs">
				<Checkbox
					label={
						<Text size="sm" fw={500}>
							{`${chosenCount} of ${countNoun(parts.length, "part")}`}
						</Text>
					}
					aria-label="Choose all parts"
					checked={allChosen}
					indeterminate={!allChosen && chosenCount > 0}
					onChange={() =>
						onExcludedKeysChange(new Set(allChosen ? keys : []))
					}
				/>
			</Box>
			<Divider />
			<ScrollArea.Autosize mah={LIST_MAX_HEIGHT} type="auto">
				<Tree
					data={data}
					tree={tree}
					withLines
					levelOffset="xl"
					expandOnClick={false}
					expandOnSpace={false}
					checkOnSpace
					px="sm"
					py={4}
					aria-label="Parts"
					renderNode={({ node, elementProps }) => (
						<div {...elementProps}>{renderRow(node.value)}</div>
					)}
				/>
			</ScrollArea.Autosize>
		</Paper>
	);
}

export default PartList;
