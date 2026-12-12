import { MANTINE_TRANSITIONS, MantineTransition } from "@mantine/core";

/** Mantine's `pop` for a floating menu, rising when it sits above its anchor and dropping when below. */
export function floatingMenuPop(above: boolean) {
	return above
		? MANTINE_TRANSITIONS.pop
		: MANTINE_TRANSITIONS["pop-top-left"];
}

/** `floatingMenuPop` growing from the middle of its anchor's edge, for a menu centered on it. */
export function centeredFloatingMenuPop(above: boolean): MantineTransition {
	return {
		...floatingMenuPop(above),
		common: { transformOrigin: `${above ? "bottom" : "top"} center` },
	};
}
