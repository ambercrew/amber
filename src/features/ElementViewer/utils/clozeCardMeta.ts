import { NodeDto } from "../../../api/elements/dto/nodeDto";
import { existsInTree } from "../../../stores/elements/elementsActions";
import { CreateMetaDto } from "../../../types/elements/createMetaDto";
import { ElementId } from "../../../types/elements/elementId";

/** Puts a cloze made in `source` under the extract its text came from, or under `source` when there's none left. Its
 * origin is `source` either way, as that's where its highlight is. */
export function clozeCardMeta(
	source: ElementId,
	extractId: string | null,
	tree: NodeDto[],
): CreateMetaDto {
	if (extractId !== null) {
		const extract: ElementId = { type: "extract", id: extractId };
		if (existsInTree(tree, extract))
			return {
				name: null,
				parent: extract,
				origin: { type: "inheritedFrom", element: source },
			};
	}
	return { name: null, parent: source, origin: { type: "inherited" } };
}
