import useAppDispatch from "../../../../hooks/useAppDispatch";
import useAppSelector from "../../../../hooks/useAppSelector";
import { openImportModal } from "../../../../stores/app/appReducer";
import { selectCurrentElement } from "../../../../stores/elements/elementsSelectors";

export interface LinkImport {
	/** `null` when the open element is a card, which can't have children. */
	importAsChild: ((url: string) => void) | null;
	importAsSibling: (url: string) => void;
}

/** Imports a link under or beside the open element through the Import modal; `null` with none open. */
export function useLinkImport(): LinkImport | null {
	const dispatch = useAppDispatch();
	const meta = useAppSelector(
		state => selectCurrentElement(state)?.data.meta,
	);
	if (!meta) return null;

	const { elementId, parent } = meta;
	return {
		importAsChild:
			elementId.type === "card"
				? null
				: url => dispatch(openImportModal({ url, parent: elementId })),
		importAsSibling: url => dispatch(openImportModal({ url, parent })),
	};
}
