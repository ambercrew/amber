import { useEffect, useState } from "react";
import { addListener, type ActionCreatorWithPayload } from "@reduxjs/toolkit";
import { useTimeout } from "@mantine/hooks";
import type { Icon } from "@phosphor-icons/react";
import { AddedIcon, AiIcon, CollectIcon } from "../../../config/icons";
import useAppDispatch from "../../../hooks/useAppDispatch";
import { addAiContextSnippet } from "../../../stores/aiContext/aiContextReducer";
import { pieceCollected } from "../../../stores/collectedPieces/collectedPiecesReducer";

const FEEDBACK_IN_MILLISECONDS = 1500;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AddAction = ActionCreatorWithPayload<any>;

/** Whether `action` was dispatched a moment ago, by the button or its shortcut. */
function useJustAdded(action: AddAction) {
	const dispatch = useAppDispatch();
	const [justAdded, setJustAdded] = useState(false);
	const { start, clear } = useTimeout(
		() => setJustAdded(false),
		FEEDBACK_IN_MILLISECONDS,
	);
	useEffect(
		() =>
			dispatch(
				addListener({
					actionCreator: action,
					effect: () => {
						setJustAdded(true);
						clear();
						start();
					},
				}),
			),
		[dispatch, action, start, clear],
	);
	return justAdded;
}

/** A button's icon and label that turn into a check and "Added" for a moment after `action`. */
function addedButtonParts(action: AddAction, ButtonIcon: Icon, label: string) {
	function AddedButtonIcon({ size }: { size?: number }) {
		return useJustAdded(action) ? (
			<AddedIcon size={size} color="var(--mantine-color-green-text)" />
		) : (
			<ButtonIcon size={size} />
		);
	}
	function AddedButtonLabel() {
		return (
			<span aria-live="polite">
				{useJustAdded(action) ? "Added" : label}
			</span>
		);
	}
	return { AddedButtonIcon, AddedButtonLabel };
}

export const {
	AddedButtonIcon: CollectButtonIcon,
	AddedButtonLabel: CollectButtonLabel,
} = addedButtonParts(pieceCollected, CollectIcon, "Collect");

export const {
	AddedButtonIcon: AiContextButtonIcon,
	AddedButtonLabel: AiContextButtonLabel,
} = addedButtonParts(addAiContextSnippet, AiIcon, "AI context");
