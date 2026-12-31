import { useEffect, useMemo, useState } from "react";
import { getElementName } from "../api/elements/api/elementsApi";
import { selectElementTree } from "../stores/elements/elementsSelectors";
import { ElementId } from "../types/elements/elementId";
import { findTreeNode } from "../utils/elementTree";
import useApi from "./useApi";
import useAppSelector from "./useAppSelector";

export interface ElementNameState {
	/** `null` while unset, loading, or failed. */
	name: string | null;
	errorMessage: string | null;
}

/** An element's current name, at once from the tree; one missing from it (e.g. trashed) is fetched. */
export default function useElementName(
	elementId: ElementId | null,
): ElementNameState {
	const { callApi, errorMessage } = useApi();
	const tree = useAppSelector(selectElementTree);
	const [resolved, setResolved] = useState<{
		id: string;
		name: string;
	} | null>(null);
	const id = elementId?.id ?? null;
	const type = elementId?.type ?? null;
	const treeName = useMemo(
		() => (id && findTreeNode(tree, id)?.meta.name) ?? null,
		[tree, id],
	);
	const inTree = treeName !== null;

	useEffect(() => {
		if (!id || !type || inTree) return;
		let cancelled = false;
		void callApi(() => getElementName({ id, type })).then(name => {
			// `undefined` means the call failed; `callApi` has set the error.
			if (!cancelled && name !== undefined) setResolved({ id, name });
		});
		return () => {
			cancelled = true;
		};
	}, [callApi, id, type, inTree, tree]);

	if (!id || inTree) return { name: treeName, errorMessage: null };
	const current = resolved?.id === id ? resolved : null;
	return {
		name: current?.name ?? null,
		errorMessage: current ? null : errorMessage,
	};
}
