import { useEffect, useState } from "react";
import { addListener } from "@reduxjs/toolkit";
import useAppDispatch from "../../../hooks/useAppDispatch";
import useAppSelector from "../../../hooks/useAppSelector";
import { cardTypeChanged } from "../../../stores/elements/elementsReducer";
import { selectElementRefreshCount } from "../../../stores/sync/syncSelectors";

/**
 * A key remounting the card's viewer, whose editors read their content only on mount: on another card, a
 * reload (a sync or an approved AI call) or a type change made here. Not on the stored type itself, which a
 * sync's reload changes before it saves what was typed.
 */
export function useCardViewerKey(cardId: string): string {
	const dispatch = useAppDispatch();
	const refreshCount = useAppSelector(selectElementRefreshCount);
	const [typeChangeCount, setTypeChangeCount] = useState(0);
	useEffect(
		() =>
			dispatch(
				addListener({
					actionCreator: cardTypeChanged,
					effect: () => setTypeChangeCount(count => count + 1),
				}),
			),
		[dispatch],
	);
	return `card-${cardId}-${refreshCount}-${typeChangeCount}`;
}
