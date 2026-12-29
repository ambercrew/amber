import { NodeDto } from "../../../api/elements/dto/nodeDto";
import { ElementId } from "../../../types/elements/elementId";
import { collectTreeIds, findTreeNode } from "../../../utils/elementTree";

/** What trashing `elementIds` takes, as everything under an element goes with it. */
export interface ElementsToTrash {
	/** Those to trash: they still exist, and none is under another. */
	elementIds: ElementId[];
	/** The ids of those and of everything under them. */
	allIds: Set<string>;
}

export function elementsToTrash(
	tree: NodeDto[],
	elementIds: ElementId[],
): ElementsToTrash {
	const nodes = elementIds.flatMap(({ id }) => findTreeNode(tree, id) ?? []);
	const roots = nodes.filter(
		node =>
			!nodes.some(
				other =>
					other !== node &&
					collectTreeIds([other]).has(node.meta.elementId.id),
			),
	);
	return {
		elementIds: roots.map(({ meta }) => meta.elementId),
		allIds: collectTreeIds(roots),
	};
}
