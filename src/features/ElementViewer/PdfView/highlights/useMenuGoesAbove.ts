import { useState } from "react";
import {
	AnchorTarget,
	useOptionalProjectorBinding,
} from "@embedpdf/react/anchored";
import { goesAbove } from "../../../../components/FloatingMenuBar/menuSide";

/**
 * Whether a menu opens above its anchor, decided once, by its full height: `Anchored` goes by the current
 * one, so would move it to the other side as pieces are added.
 */
export function useMenuGoesAbove(
	{ page, bounds }: Pick<AnchorTarget, "page" | "bounds">,
	prefersAbove: boolean,
): boolean {
	const projector = useOptionalProjectorBinding()?.projector;
	const [above] = useState(() => {
		const view = projector?.view();
		const box = bounds && projector?.toScreen(page, bounds);
		if (!view || !box) return prefersAbove;
		return goesAbove(prefersAbove, {
			above: box.y - view.y,
			below: view.y + view.height - (box.y + box.height),
		});
	});
	return above;
}
