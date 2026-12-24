import { useLayoutEffect } from "react";
import FolderView from "./FolderView";
import ElementContentViewer from "./ElementContentViewer";
import useAppSelector from "../../../hooks/useAppSelector";
import { useMainScrollElement } from "../../../components/AppLayout/appLayoutContext";
import { useElementParams } from "../../../hooks/useElementParams";
import { showHeadroom } from "../../../hooks/useElementHeadroom";
import { selectCurrentElement } from "../../../stores/elements/elementsSelectors";

export default function ElementViewer() {
	const currentElement = useAppSelector(selectCurrentElement);
	const routeElementId = useElementParams();
	const scrollElement = useMainScrollElement();
	const currentId = currentElement?.data.meta.elementId.id;

	// The scroller outlives the elements, so each would open scrolled as the last one was left.
	useLayoutEffect(() => {
		if (!scrollElement) return;
		scrollElement.scrollTo({ top: 0, behavior: "instant" });
		showHeadroom(scrollElement);
	}, [currentId, scrollElement]);

	// Arriving from a page with no element (e.g. the browser), the route's element is still loading.
	if (routeElementId && !currentElement) return null;

	if (!currentElement || currentElement.type === "folder") {
		return <FolderView />;
	}

	return <ElementContentViewer currentElement={currentElement} />;
}
