import { useEffect, useState } from "react";
import { Button, Group, Text } from "@mantine/core";
import { useWindowEvent } from "@mantine/hooks";
import { addListener, isAnyOf } from "@reduxjs/toolkit";
import useAppDispatch from "../../../../hooks/useAppDispatch";
import {
	addTreeNodes,
	removeTreeNode,
	setTree,
} from "../../../../stores/elements/elementsReducer";
import { PRIORITY_CHANGED } from "../../../../types/events/priorityChangedEvent";
import { countNoun } from "../../../../utils/countNoun";

interface PriorityUndoMessageProps {
	count: number;
	onUndo: () => void;
}

/** Offers Undo until the queue changes in another way, when the old positions mean other places. */
export default function PriorityUndoMessage({
	count,
	onUndo,
}: PriorityUndoMessageProps) {
	const dispatch = useAppDispatch();
	const [outdated, setOutdated] = useState(false);
	useWindowEvent(PRIORITY_CHANGED, () => setOutdated(true));

	// Elements created, trashed, restored or synced.
	useEffect(
		() =>
			dispatch(
				addListener({
					matcher: isAnyOf(addTreeNodes, removeTreeNode, setTree),
					effect: () => setOutdated(true),
				}),
			),
		[dispatch],
	);

	return (
		<Group justify="space-between" wrap="nowrap">
			<Text size="sm">
				Priority set for {countNoun(count, "element")}
			</Text>
			{!outdated && (
				<Button size="compact-sm" variant="subtle" onClick={onUndo}>
					Undo
				</Button>
			)}
		</Group>
	);
}
