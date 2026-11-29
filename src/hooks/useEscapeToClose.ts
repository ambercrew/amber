import { useWindowEvent } from "@mantine/hooks";

/**
 * Closes an overlay on Escape only while `isTopmost`, so nested modals and drawers close one at a
 * time: Mantine's own handling closes every open one outside a `Modal.Stack`.
 */
export function useEscapeToClose(
	onClose: () => void,
	enabled: boolean,
	isTopmost: () => boolean,
) {
	useWindowEvent(
		"keydown",
		event => {
			if (
				event.key !== "Escape" ||
				event.isComposing ||
				event.defaultPrevented ||
				!enabled ||
				!isTopmost()
			)
				return;
			// Mantine marks inputs whose own Escape (e.g. closing a dropdown) comes first.
			const target = event.target as HTMLElement | null;
			if (
				target?.getAttribute?.("data-mantine-stop-propagation") ===
				"true"
			)
				return;
			// Marks it handled: the next listener may see itself topmost once this one has closed.
			event.preventDefault();
			onClose();
		},
		{ capture: true },
	);
}
